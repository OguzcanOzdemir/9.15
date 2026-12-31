-- Şikâyet ve engelleme. Şikâyet edilen adı üç ayrı üye bildirince ad kendiliğinden kalkar; gerisine oyunun sahibi bakar:
--   select * from private.open_reports;            bekleyen şikâyetler
--   select private.hide_name('OYUNCU');            adı kaldırır
--   select private.ban('OYUNCU');                  adı ve puanları kaldırır; ad vermeyi, düelloyu ve arkadaşlığı kapatır
--   update private.reports set closed = true where player = 'OYUNCU';   bakıldı, yapılacak bir şey yok

-- Oyuncu kaydına yazan istekler sıraya girmesin: kilit hemen alınamazsa kurulum vazgeçer
set local lock_timeout = '2s';

-- a, b'yi engelledi
create table private.blocks (
  a uuid not null references auth.users (id) on delete cascade,
  b uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
create index blocks_b on private.blocks (b);

create table private.reports (
  id bigint generated always as identity primary key,
  -- Bildiren hesabını silse de şikâyet durur
  sender uuid references auth.users (id) on delete set null,
  player uuid not null references auth.users (id) on delete cascade,
  -- Şikâyet edildiği andaki adı
  name text not null,
  why text not null check (why in ('ad', 'hile', 'davranis')),
  at timestamptz not null default now(),
  closed boolean not null default false,
  -- Bu ad şikâyet üzerine kaldırıldı, oyuncu onu yeniden alamaz
  hidden boolean not null default false,
  unique (sender, player, name, why)
);
create index reports_player on private.reports (player);

create table private.bans (
  player uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
alter table private.blocks enable row level security;
alter table private.reports enable row level security;
alter table private.bans enable row level security;
revoke all on private.blocks, private.reports, private.bans from public, anon, authenticated;

create view private.open_reports as
  select r.player, p.name as now, r.name, r.why, count(*) as times, count(distinct r.sender) filter (where private.is_member(r.sender)) as members, max(r.at) as last
  from private.reports r join public.players p on p.id = r.player where not r.closed
  group by r.player, p.name, r.name, r.why order by times desc, last desc;
revoke all on private.open_reports from public, anon, authenticated;

-- Yardımcılar --------------------------------------------------------------------------------------

/* İkisinden biri ötekini engellemiş */
create function private.blocked(u uuid, p uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select from private.blocks where (a = u and b = p) or (a = p and b = u)) $$;

/* Adı numaraya döner; oyuncu başka bir ad yazabilir */
create function private.hide_name(p uuid) returns void language sql set search_path = '' as $$
  update private.reports r set closed = true, hidden = true from public.players x
    where r.player = p and r.why = 'ad' and x.id = p and not x.guest and r.name = x.name;
  update public.players set name = 'Misafir ' || (10000 + floor(random() * 90000))::integer, guest = true where id = p and not guest;
$$;

create function private.ban(p uuid) returns void language sql set search_path = '' as $$
  insert into private.bans (player) values (p) on conflict do nothing;
  select private.hide_name(p);
  update private.reports set closed = true where player = p;
  delete from public.games where player = p and mode <> 'duello';
  delete from private.queue where player = p;
$$;

/* Üyelik isteyen her iş buradan geçer: ad, düello, arkadaşlık */
create or replace function private.need_member(u uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not private.is_member(u) then raise exception 'uyelik_gerek'; end if;
  if exists (select from private.bans where player = u) then raise exception 'hesap_kapali'; end if;
end $$;

-- Oyuncunun yaptıkları -----------------------------------------------------------------------------

/* Adı herkes görür, misafir de bildirebilir. Adın kendiliğinden kalkmasında yalnızca üyeler sayılır. */
create function public.report_player(p_tag uuid, p_why text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x public.players;
begin
  select * into x from public.players where tag = p_tag and not guest and id <> u;
  if not found or p_why is null or p_why not in ('ad', 'hile', 'davranis') then raise exception 'oyuncu_yok'; end if;
  if (select count(*) from private.reports where sender = u and at > now() - interval '1 day') >= 20 then raise exception 'cok_hizli'; end if;
  insert into private.reports (sender, player, name, why) values (u, x.id, x.name, p_why) on conflict do nothing;
  if p_why = 'ad' and (select count(*) from private.reports where player = x.id and name = x.name and why = 'ad' and not closed and private.is_member(sender)) >= 3 then
    perform private.hide_name(x.id);
  end if;
end $$;

/* Engelleyen ve engellenen birbirini listede görmez, istek gönderemez, düelloda eşleşmez; arkadaşlarsa ayrılırlar */
create function public.block_player(p_tag uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := (select id from public.players where tag = p_tag and id <> u);
begin
  if x is null then raise exception 'oyuncu_yok'; end if;
  if (select count(*) from private.blocks where a = u) >= 500 then raise exception 'cok_hizli'; end if;
  insert into private.blocks (a, b) values (u, x) on conflict do nothing;
  delete from private.friends where (a = u and b = x) or (a = x and b = u);
end $$;

create function public.unblock_player(p_tag uuid) returns void language sql security definer set search_path = '' as
$$ delete from private.blocks where a = auth.uid() and b = (select id from public.players where tag = p_tag) $$;

create function public.my_blocks() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tag', p.tag, 'name', p.name) order by b.at desc), '[]')
  from private.blocks b join public.players p on p.id = b.b where b.a = auth.uid()
$$;

revoke execute on function private.blocked(uuid, uuid), private.hide_name(uuid), private.ban(uuid), public.report_player(uuid, text), public.block_player(uuid), public.unblock_player(uuid), public.my_blocks() from public, anon, authenticated;
grant execute on function public.report_player(uuid, text), public.block_player(uuid), public.unblock_player(uuid) to authenticated;
grant execute on function public.my_blocks() to anon, authenticated;

-- Engelin ve kaldırılan adın gözetildiği yerler ----------------------------------------------------

create or replace function public.set_name(p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.need_user();
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  perform private.need_member(u);
  if n !~ '^[A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ ._-]{2,16}$' or n !~ '[A-Za-z0-9çğıöşüÇĞİÖŞÜ]' then raise exception 'ad_gecersiz'; end if;
  if not private.name_ok(n) or exists (select from private.reports where player = u and hidden and private.fold(name) = private.fold(n)) then raise exception 'ad_uygunsuz'; end if;
  insert into public.players (id, name) values (u, n) on conflict (id) do update set name = excluded.name, guest = false;
  return n;
end $$;

create or replace function private.by_tag(u uuid, p_tag uuid) returns uuid language plpgsql stable set search_path = '' as $$
declare x uuid;
begin
  perform private.need_member(u);
  select id into x from public.players where tag = p_tag and not guest and id <> u and not private.blocked(u, id);
  if x is null then raise exception 'oyuncu_yok'; end if;
  return x;
end $$;

create or replace function private.listed(u uuid, p public.players) returns boolean language sql stable set search_path = '' as $$
  select not p.guest and not private.blocked(u, p.id) and (p.id is not distinct from u or private.is_member(p.id) or private.bond(u, p.id) is not null
    or not exists (select from public.players q where not q.guest and private.fold(q.name) = private.fold(p.name) and q.id <> p.id
      and (private.is_member(q.id) or (q.seen_at, q.id) > (p.seen_at, p.id))))
$$;

/* Engellenenin kurduğu düello kapalı görünür */
create or replace function private.duel_closed(d public.duels, u uuid) returns boolean language sql stable set search_path = '' as $$
  select case when d.turn_at is null then exists (select from public.games where duel = d.code and started_at is not null) or private.blocked(u, d.owner)
    else private.duel_over(d) or u is null or u not in (coalesce(d.a, d.b), coalesce(d.b, d.a)) end
$$;

create or replace function public.duel_find(p_fresh boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); mine text; other uuid; c text;
begin
  perform private.need_name(u);
  -- Aynı anda arayanlar sırayla bakar; iki kişi birbirini iki ayrı düelloya çekmez
  perform pg_advisory_xact_lock(915);
  delete from private.queue where seen_at < now() - interval '30 seconds' or (p_fresh and player = u);
  select duel into mine from private.queue where player = u;
  if mine is not null then return mine; end if;
  if p_fresh and (select count(*) from public.games where player = u and mode = 'duello' and created_at > now() - interval '1 hour') >= 120 then raise exception 'cok_hizli'; end if;
  select player into other from private.queue where player <> u and duel is null and seen_at > now() - interval '5 seconds' and not private.blocked(u, player) order by since limit 1;
  if other is not null then
    c := private.open_duel(null);
    perform private.seat(c, u), private.seat(c, other);
    update private.queue set duel = c where player = other;
  end if;
  insert into private.queue (player, duel) values (u, c) on conflict (player) do update set seen_at = now(), duel = excluded.duel;
  return c;
end $$;

create or replace function public.duel_next(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels;
begin
  perform private.need_member(u);
  select * into d from public.duels where code = lower(p_code) for update;
  if not found or not exists (select from public.games where duel = d.code and player = u) then raise exception 'duello_yok'; end if;
  if private.blocked(d.a, d.b) then raise exception 'duello_dolu'; end if;
  if d.next is null then
    d.next := private.open_duel(u);
    update public.duels set next = d.next where code = d.code;
  end if;
  perform private.seat(d.next, u);
  return d.next;
end $$;

/* tag: satırdaki oyuncu bildirilebilsin ve engellenebilsin diye tabloyla birlikte saklanır; numaralı misafirin yoktur */
create or replace function private.board(p_mode text, p_start date, p_age interval) returns private.boards
language plpgsql volatile set search_path = '' as $$
declare
  b private.boards;
  since timestamptz := p_start::timestamp at time zone 'Europe/Istanbul';
begin
  select * into b from private.boards where mode = p_mode and start = p_start;
  if not private.turn(p_mode || p_start, b.at, p_age) then return b; end if;

  with s as materialized (
    select p.id as player, p.name, case when not p.guest then p.tag end as tag, g.total, g.finished_at as at from public.players p join public.games g on g.player = p.id
    where p.name is not null and g.mode = p_mode and g.total > 0 and case when p_mode = 'gunluk' then g.day = p_start else g.finished_at >= since end
  ),
  top as (
    select t.*, (select g.goals from public.games g where g.player = t.player and g.mode = p_mode and g.total = t.total and g.finished_at = t.at limit 1) as goals
    from (select *, rank() over (order by total desc) as rank from s order by total desc, at limit 100) t
  ),
  n as (select count(distinct player) as named from s),
  -- Adı olan olmayan bütün oyuncular
  a as (select count(*) as everyone from (
    select from public.games g where g.player is not null and g.mode = p_mode and g.total > 0
      and case when p_mode = 'gunluk' then g.day = p_start else g.finished_at >= since end group by g.player) x)
  select p_mode, p_start, clock_timestamp(), jsonb_build_object(
    'players', n.named,
    'unnamed', a.everyone - n.named,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('player', player, 'tag', tag, 'rank', rank, 'name', name, 'total', total, 'goals', goals, 'at', at) order by total desc, at) from top), '[]'),
    -- Geçen haftanın ya da dünün birincisi; her oyuncunun en iyisine dizinden bakılır
    'last', case when p_mode = 'gunluk' or isfinite(p_start) then (
      select jsonb_build_object('name', p.name, 'total', x.total) from public.players p cross join lateral (
        select g.total, g.finished_at from public.games g where g.player = p.id and g.mode = p_mode and g.total > 0
          and case when p_mode = 'gunluk' then g.day = p_start - 1 else g.finished_at >= since - interval '7 days' and g.finished_at < since end
        order by g.total desc, g.finished_at limit 1) x
      where p.name is not null order by x.total desc, x.finished_at limit 1) end),
    coalesce((select array_agg(total order by total) from s), '{}')
    into b from n, a;
  insert into private.boards values (b.*) on conflict (mode, start) do update set at = excluded.at, data = excluded.data, totals = excluded.totals;
  return b;
end $$;

/* Oyuncunun engellediği kişi ona görünmez */
create or replace function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  my_name text;
  my_total integer;
  my_goals integer;
  my_at timestamptz;
  b private.boards;
  first date := case when p_mode = 'gunluk' then private.today() when p_period = 'tum' then '-infinity'
    else (private.week_start() at time zone 'Europe/Istanbul')::date end;
begin
  if p_mode is null or p_mode not in ('sonsuz', 'sure', 'gunluk') then return jsonb_build_object('players', 0, 'unnamed', 0, 'rows', '[]'::jsonb, 'last', null); end if;
  b := private.board(p_mode, first);
  select name into my_name from public.players where id = u;
  if my_name is not null then
    select total, goals, finished_at into my_total, my_goals, my_at from public.games where player = u and mode = p_mode and total > 0
      and case when p_mode = 'gunluk' then day = first else finished_at >= first::timestamp at time zone 'Europe/Istanbul' end
      order by total desc, finished_at limit 1;
  end if;
  return (b.data - 'rows') || jsonb_build_object('rows', (
    with r as (
      select (x->>'rank')::integer as rank, x->>'name' as name, (x->>'total')::integer as total, (x->>'goals')::integer as goals,
        (x->>'at')::timestamptz as at, (x->>'player')::uuid is not distinct from u as me, x->'tag' as tag from jsonb_array_elements(b.data->'rows') x
        where not exists (select from private.blocks where a = u and private.blocks.b = (x->>'player')::uuid)
    ), a as (
      select * from r
      union all
      select private.rank_in(b, my_total), my_name, my_total, my_goals, my_at, true, null
        where my_total is not null and not exists (select from r where me and total >= my_total)
    )
    select coalesce(jsonb_agg(jsonb_build_object('rank', rank, 'name', case when me then coalesce(my_name, name) else name end,
      'total', total, 'goals', goals, 'me', me, 'tag', tag) order by total desc, at), '[]') from a));
end $$;

create or replace function private.duel_board(p_start date) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare b private.boards;
begin
  select * into b from private.boards where mode = 'duello' and start = p_start;
  if private.turn('duello' || p_start, b.at, '2 minutes') then
    with tally as (
      select g.player, p.name, p.tag, count(*) as played, count(*) filter (where g.result = 1) as won, count(*) filter (where g.result = -1) as lost, max(g.finished_at) as at
      from public.games g join public.players p on p.id = g.player and not p.guest
      where g.result is not null and (p_start = '-infinity' or g.finished_at >= p_start::timestamp at time zone 'Europe/Istanbul')
      group by g.player, p.name, p.tag
    ), ranked as (
      select player, jsonb_build_object('rank', rank() over (order by won desc, lost, played desc), 'name', name, 'tag', tag, 'played', played, 'won', won, 'lost', lost) as line,
        row_number() over (order by won desc, lost, played desc, at) as n from tally
    )
    select jsonb_build_object('players', count(*),
      'rows', coalesce(jsonb_agg(line || jsonb_build_object('player', player) order by n) filter (where n <= 50), '[]'),
      'rest', coalesce(jsonb_object_agg(player, line) filter (where n > 50), '{}')) into b.data from ranked;
    insert into private.boards values ('duello', p_start, clock_timestamp(), b.data, '{}') on conflict (mode, start) do update set at = excluded.at, data = excluded.data;
  end if;
  return b.data;
end $$;

create or replace function public.duelists(p_period text default 'tum') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  b jsonb := private.duel_board(case when p_period = 'tum' then '-infinity' else (private.week_start() at time zone 'Europe/Istanbul')::date end);
  mine jsonb := b->'rest'->u::text;
begin
  return jsonb_build_object('players', b->'players', 'rows',
    (select coalesce(jsonb_agg(x - 'player' || jsonb_build_object('me', (x->>'player')::uuid is not distinct from u) order by n), '[]') from jsonb_array_elements(b->'rows') with ordinality r (x, n)
      where not exists (select from private.blocks where a = u and private.blocks.b = (x->>'player')::uuid))
    || case when mine is null then '[]' else jsonb_build_array(mine || '{"me": true}') end);
end $$;

create or replace function public.players(p_skip integer default 0) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with here as materialized (select distinct player as id from private.online where player is not null and seen_at > now() - interval '50 seconds'),
  bonds as materialized (select case when a = auth.uid() then b else a end as id, private.bond(a, b) = 'arkadas' as friend from private.friends where a = auth.uid() or b = auth.uid()),
  -- Engelleyen ve engellenen birbirini görmez
  walls as materialized (select case when a = auth.uid() then b else a end as id from private.blocks where a = auth.uid() or b = auth.uid()),
  l as materialized (select p.id, p.name, p.seen_at, h.id is not null as here, b.friend from public.players p
    left join auth.users m on m.id = p.id and not m.is_anonymous left join here h on h.id = p.id left join bonds b on b.id = p.id
    where not p.guest and p.id not in (select id from walls) and (m.id is not null or p.id = auth.uid() or b.id is not null or private.listed(auth.uid(), p))),
  near as (select l.*, row_number() over (order by l.id = auth.uid() desc nulls last, nullif(l.friend, false) desc nulls last, private.fold(l.name)) as n from l where l.here and p_skip = 0),
  far as (select l.* from l where not l.here order by l.seen_at desc, l.id offset greatest(p_skip, 0) limit 50)
  select jsonb_build_object(
    'online', private.online_count(),
    'playing', (select count(distinct coalesce(player, id)) from private.online where play and seen_at > now() - interval '50 seconds'),
    'named', (select count(*) from l where here),
    'total', (select count(*) from l),
    'near', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.n) from near x join public.players p on p.id = x.id where x.n <= 100), '[]'),
    'far', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.seen_at desc, x.id) from far x join public.players p on p.id = x.id), '[]'))
$$;

/* Girilen hesap misafirin oyunlarını, düellolarını, adını, engellerini ve şikâyetlerini devralır; misafir hesabı silinir */
create or replace function public.take_transfer(p_token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); g uuid;
begin
  delete from private.transfers where token = p_token and created_at > now() - interval '1 hour' returning player into g;
  if g is null or g = u then return false; end if;
  delete from public.games x where x.player = g and x.duel is not null and exists (select from public.games y where y.duel = x.duel and y.player = u);
  update public.games set player = u where player = g;
  update public.duels set owner = u where owner = g;
  -- İki hesabın ortak arkadaşı bir kez kalır
  delete from private.friends f where (f.a = g and (f.b = u or private.bond(u, f.b) is not null or exists (select from private.friends y where y.a = f.b and y.b = u)))
    or (f.b = g and (f.a = u or private.bond(u, f.a) is not null or exists (select from private.friends y where y.a = f.a and y.b = u)));
  update private.friends set a = u where a = g;
  update private.friends set b = u where b = g;
  insert into private.blocks (a, b, at) select u, b, at from private.blocks where a = g and b <> u on conflict do nothing;
  delete from private.friends f using private.blocks x where x.a = u and ((f.a = u and f.b = x.b) or (f.a = x.b and f.b = u));
  update private.reports r set sender = u where sender = g and player <> u
    and not exists (select from private.reports y where y.sender = u and y.player = r.player and y.name = r.name and y.why = r.why);
  insert into public.players (id, name, guest) select u, name, guest from public.players where id = g
    on conflict (id) do update set name = excluded.name, guest = excluded.guest where players.guest;
  delete from auth.users where id = g and is_anonymous;
  return true;
end $$;
