/*
 * Kalabalıkla büyüyen işler seyrek hesaplanır: çevrim içi sayısı dakikada, lider tablosu ve düello sıralaması iki dakikada bir.
 * Oyuncular listesi yine o anı gösterir, yalnızca aynı sonuca kısa yoldan varır.
 */

/* Saklanan sonucu yenileme sırası bu istekte mi: eskidiyse gelenlerden yalnızca biri yeniler, hiç yoksa ilki beklenir. */
create function private.turn(p_key text, p_at timestamptz, p_age interval) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  if p_at is null then
    perform pg_advisory_xact_lock(916, hashtext(p_key));
    return true;
  end if;
  return p_at <= clock_timestamp() - p_age and not current_setting('transaction_read_only')::boolean and pg_try_advisory_xact_lock(916, hashtext(p_key));
end $$;
revoke execute on function private.turn(text, timestamptz, interval) from public, anon, authenticated;

-- Çevrim içi sayısı -------------------------------------------------------------------------------

/* people: çevrim içi kişi, pages: kayıtlı sayfa */
create unlogged table private.crowd (one boolean primary key default true check (one), at timestamptz not null, people integer not null, pages integer not null);
alter table private.crowd enable row level security;

create function private.crowd_now() returns private.crowd
language plpgsql volatile set search_path = '' as $$
declare c private.crowd;
begin
  select * into c from private.crowd;
  if private.turn('crowd', c.at, '1 minute') then
    select true, clock_timestamp(), greatest(1, count(distinct coalesce(player, id)) filter (where seen_at > now() - interval '50 seconds')), count(*) into c from private.online;
    insert into private.crowd values (c.*) on conflict (one) do update set at = excluded.at, people = excluded.people, pages = excluded.pages;
  end if;
  return c;
end $$;
revoke execute on function private.crowd_now() from public, anon, authenticated;

create or replace function private.online_count() returns bigint language sql volatile set search_path = '' as $$ select (private.crowd_now()).people $$;

create or replace function public.hello(p_id uuid, p_play boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid()); m boolean := private.is_member(auth.uid()); c private.crowd := private.crowd_now();
begin
  if p_id is not null and c.pages < 20000 then
    insert into private.online (id, player, play) values (p_id, u, coalesce(p_play, false))
      on conflict (id) do update set seen_at = now(), player = excluded.player, play = excluded.play;
  end if;
  if random() < 0.02 then
    delete from private.online where id in (select id from private.online where seen_at < now() - interval '3 minutes' for update skip locked);
  end if;
  update public.players set seen_at = now() where id = u and seen_at < now() - interval '1 minute';
  return jsonb_build_object(
    'online', c.people,
    'member', m,
    'name', (select name from public.players where id = u and not guest),
    'requests', (select count(*) from private.friends where m and b = u and state = 'istek'),
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where m and i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;

-- Lider tablosu -----------------------------------------------------------------------------------

/* Tablonun en çok iki dakika eskimiş hali; p_start: günün maçında gün, haftalık tabloda haftanın başı, bütün zamanlarda -infinity */
create function private.board(p_mode text, p_start date) returns private.boards
language sql volatile set search_path = '' as $$ select private.board(p_mode, p_start, '2 minutes') $$;
revoke execute on function private.board(text, date) from public, anon, authenticated;

/* İlk 100 oyun gelir; oyuncunun en iyi oyunu orada yoksa o da eklenir. players ve unnamed kişi sayısıdır. */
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
        (x->>'at')::timestamptz as at, (x->>'player')::uuid is not distinct from u as me from jsonb_array_elements(b.data->'rows') x
    ), a as (
      select * from r
      union all
      select private.rank_in(b, my_total), my_name, my_total, my_goals, my_at, true
        where my_total is not null and not exists (select from r where me and total >= my_total)
    )
    select coalesce(jsonb_agg(jsonb_build_object('rank', rank, 'name', case when me then coalesce(my_name, name) else name end,
      'total', total, 'goals', goals, 'me', me) order by total desc, at), '[]') from a));
end $$;

/* Oyun sonundaki sıra, en iyi oyunun tablodaki sırasıdır */
create or replace function public.record_game(p_game uuid, p_player uuid, p_total integer, p_goals integer, p_shots integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; since timestamptz; best integer; first date;
begin
  update public.games set finished_at = now(), total = p_total, goals = p_goals, shots = p_shots
    where id = p_game and player = p_player and started_at is not null and finished_at is null;
  -- Yanıtı kaybolan istek yinelenirse aynı sonucu alır
  select * into g from public.games where id = p_game and player = p_player;
  if g.total is null then raise exception 'oyun_yok'; end if;
  if g.mode = 'duello' then return jsonb_build_object('total', g.total, 'duel', g.duel); end if;
  since := case when g.mode = 'gunluk' then '-infinity' else private.week_start() end;
  first := case when g.mode = 'gunluk' then g.day else (since at time zone 'Europe/Istanbul')::date end;
  select max(total) into best from public.games where player = p_player and mode = g.mode and finished_at >= since and day is not distinct from g.day;
  return jsonb_build_object('total', g.total, 'best', best, 'rank', private.rank_in(private.board(g.mode, first), best));
end $$;

-- Düello sıralaması ---------------------------------------------------------------------------------

/* Saklanan düello sıralaması private.boards içinde durur: rows ilk 50, rest geri kalanların satırları (oyuncuya göre) */
create function private.duel_board(p_start date) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare b private.boards;
begin
  select * into b from private.boards where mode = 'duello' and start = p_start;
  if private.turn('duello' || p_start, b.at, '2 minutes') then
    with tally as (
      select g.player, p.name, count(*) as played, count(*) filter (where g.result = 1) as won, count(*) filter (where g.result = -1) as lost, max(g.finished_at) as at
      from public.games g join public.players p on p.id = g.player and not p.guest
      where g.result is not null and (p_start = '-infinity' or g.finished_at >= p_start::timestamp at time zone 'Europe/Istanbul')
      group by g.player, p.name
    ), ranked as (
      select player, jsonb_build_object('rank', rank() over (order by won desc, lost, played desc), 'name', name, 'played', played, 'won', won, 'lost', lost) as line,
        row_number() over (order by won desc, lost, played desc, at) as n from tally
    )
    select jsonb_build_object('players', count(*),
      'rows', coalesce(jsonb_agg(line || jsonb_build_object('player', player) order by n) filter (where n <= 50), '[]'),
      'rest', coalesce(jsonb_object_agg(player, line) filter (where n > 50), '{}')) into b.data from ranked;
    insert into private.boards values ('duello', p_start, clock_timestamp(), b.data, '{}') on conflict (mode, start) do update set at = excluded.at, data = excluded.data;
  end if;
  return b.data;
end $$;
revoke execute on function private.duel_board(date) from public, anon, authenticated;

create or replace function public.duelists(p_period text default 'tum') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  b jsonb := private.duel_board(case when p_period = 'tum' then '-infinity' else (private.week_start() at time zone 'Europe/Istanbul')::date end);
  mine jsonb := b->'rest'->u::text;
begin
  return jsonb_build_object('players', b->'players', 'rows',
    (select coalesce(jsonb_agg(x - 'player' || jsonb_build_object('me', (x->>'player')::uuid is not distinct from u) order by n), '[]') from jsonb_array_elements(b->'rows') with ordinality r (x, n))
    || case when mine is null then '[]' else jsonb_build_array(mine || '{"me": true}') end);
end $$;

-- Oyuncular ---------------------------------------------------------------------------------------

/* Kimin üye, çevrim içi ve arkadaş olduğuna her oyuncu için ayrı ayrı değil, bir kerede bakılır */
create or replace function public.players(p_skip integer default 0) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with here as materialized (select distinct player as id from private.online where player is not null and seen_at > now() - interval '50 seconds'),
  bonds as materialized (select case when a = auth.uid() then b else a end as id, private.bond(a, b) = 'arkadas' as friend from private.friends where a = auth.uid() or b = auth.uid()),
  l as materialized (select p.id, p.name, p.seen_at, h.id is not null as here, b.friend from public.players p
    left join auth.users m on m.id = p.id and not m.is_anonymous left join here h on h.id = p.id left join bonds b on b.id = p.id
    where not p.guest and (m.id is not null or p.id = auth.uid() or b.id is not null or private.listed(auth.uid(), p))),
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

-- Takılan istek kuyruğu tutmasın
alter role authenticated set statement_timeout = '4s';
notify pgrst, 'reload config';

-- İlk gelenler beklemesin
select private.online_count() is not null, private.duel_board('-infinity') is not null, private.duel_board((private.week_start() at time zone 'Europe/Istanbul')::date) is not null;
