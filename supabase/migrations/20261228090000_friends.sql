-- Arkadaşlık: çevrim içi oyuncular, ada göre arama, istek ve arkadaşı düelloya çağırma.

-- tag: öteki oyunculara gösterilen kimlik. Hesabın kendi kimliği hiç dışarı verilmez.
alter table public.players add column tag uuid not null default gen_random_uuid();
create unique index players_tag on public.players (tag);
-- Sayfayı açan oyuncunun hesabı varsa kimin çevrim içi olduğu da bilinir
alter table private.online add column player uuid references auth.users (id) on delete cascade;
create index online_player on private.online (player, seen_at);

-- a isteği gönderen. ret: b reddetti; a bunu görmez, isteği bir hafta bekliyor sanır
create table private.friends (
  a uuid not null references auth.users (id) on delete cascade,
  b uuid not null references auth.users (id) on delete cascade,
  state text not null default 'istek' check (state in ('istek', 'arkadas', 'ret')),
  at timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
create unique index friends_pair on private.friends (least(a, b), greatest(a, b));
create index friends_b on private.friends (b);
-- Bekleme odasındaki oyuncunun çağırdığı arkadaşlar
create table private.invites (
  code text not null references public.duels (code) on delete cascade,
  player uuid not null references auth.users (id) on delete cascade,
  declined boolean not null default false,
  at timestamptz not null default now(),
  primary key (code, player)
);
create index invites_player on private.invites (player, at desc);
alter table private.friends enable row level security;
alter table private.invites enable row level security;

-- Yardımcılar --------------------------------------------------------------------------------------

/* Aramada büyük küçük harf ve Türkçe harf farkı gözetilmez */
create function private.fold(n text) returns text language sql immutable set search_path = '' as
$$ select lower(translate(n, 'İIÇĞÖŞÜçğıöşüÂÎÛâîû', 'iicgosucgiosuaiuaiu')) $$;

create function private.is_on(p uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select from private.online where player = p and seen_at > now() - interval '50 seconds') $$;

/* u ile p arasında ne var: arkadas, giden (u istedi), gelen (p istedi) ya da null */
create function private.bond(u uuid, p uuid) returns text language sql stable set search_path = '' as $$
  select case when state = 'arkadas' then 'arkadas' when a = u then 'giden' when state = 'istek' then 'gelen' end
  from private.friends where (a = u and b = p) or (a = p and b = u)
$$;

/* Bir oyuncunun ötekilere görünen yüzü */
create function private.card(u uuid, p public.players) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('tag', p.tag, 'name', p.name, 'on', private.is_on(p.id), 'me', p.id is not distinct from u, 'bond', private.bond(u, p.id),
    'best', (select max(g.total) from public.games g where g.player = p.id and g.mode = 'sonsuz'))
$$;

create function private.by_tag(u uuid, p_tag uuid) returns uuid language plpgsql stable set search_path = '' as $$
declare x uuid;
begin
  select id into x from public.players where tag = p_tag and not guest and id <> u;
  if x is null then raise exception 'oyuncu_yok'; end if;
  return x;
end $$;

-- Çevrim içi ---------------------------------------------------------------------------------------

/* Açık sayfa 10 saniyede bir haber verir; bekleyen istek sayısını ve düello çağrısını alır */
create function public.hello(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid());
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id, player) values (p_id, u) on conflict (id) do update set seen_at = now(), player = excluded.player;
  end if;
  delete from private.online where seen_at < now() - interval '3 minutes';
  return jsonb_build_object(
    'online', greatest(1, (select count(*) from private.online where seen_at > now() - interval '50 seconds')),
    'requests', (select count(*) from private.friends where b = u and state = 'istek'),
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;

/* Çevrim içi oyuncular, arkadaşlar önce. Adını yazmamış olanlar yalnızca sayılır. */
create function public.people() returns jsonb language sql stable security definer set search_path = '' as $$
  with o as (select id, player from private.online where seen_at > now() - interval '50 seconds'),
  named as (select p.* from public.players p where not p.guest and p.id in (select player from o)),
  shown as (select private.card(auth.uid(), n::public.players) as c from named n order by private.bond(auth.uid(), n.id) = 'arkadas' desc nulls last, private.fold(n.name) limit 100)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(c) from shown), '[]'),
    'others', (select count(distinct coalesce(player, id)) from o where player is null or player not in (select id from named)) + greatest(0, (select count(*) from named) - 100))
$$;

-- Arkadaşlar ---------------------------------------------------------------------------------------

create function public.my_friends() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(c order by array_position(array['gelen', 'arkadas', 'giden'], c ->> 'bond'), c -> 'on' desc, private.fold(c ->> 'name')), '[]')
  from (select private.card(auth.uid(), p) as c from private.friends f join public.players p on p.id = case when f.a = auth.uid() then f.b else f.a end
    where (f.a = auth.uid() or f.b = auth.uid()) and not (f.b = auth.uid() and f.state = 'ret')) t
$$;

create function public.find_players(p_text text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.need_user(); q text := private.fold(btrim(coalesce(p_text, '')));
begin
  if char_length(q) < 2 then return '[]'; end if;
  return (select coalesce(jsonb_agg(c), '[]') from (
    select private.card(u, p) as c from public.players p where not p.guest and p.id <> u and position(q in private.fold(p.name)) > 0
    order by private.fold(p.name) = q desc, position(q in private.fold(p.name)), private.is_on(p.id) desc, p.name limit 20) t);
end $$;

/* İstek gönderir; öteki daha önce istemişse arkadaş olurlar. Yeni durumu döndürür. */
create function public.ask_friend(p_tag uuid) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  if not exists (select from public.players where id = u and not guest) then raise exception 'ad_gerek'; end if;
  update private.friends set state = 'arkadas', at = now() where a = x and b = u and state <> 'arkadas';
  if not found then
    if (select count(*) from private.friends where a = u and state <> 'arkadas') >= 50 or (select count(*) from private.friends where u in (a, b)) >= 300 then raise exception 'cok_istek'; end if;
    insert into private.friends (a, b) values (u, x) on conflict do nothing;
    update private.friends set state = 'istek', at = now() where a = u and b = x and state = 'ret' and at < now() - interval '7 days';
  end if;
  return private.bond(u, x);
end $$;

create function public.answer_friend(p_tag uuid, p_yes boolean) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  update private.friends set state = case when p_yes then 'arkadas' else 'ret' end, at = now() where a = x and b = u and state = 'istek';
  return private.bond(u, x);
end $$;

/* Arkadaşlığı bitirir ya da gönderilmiş isteği geri çeker */
create function public.drop_friend(p_tag uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  delete from private.friends where ((a = u and b = x) or (a = x and b = u)) and (state = 'arkadas' or (a = u and state = 'istek'));
end $$;

-- Düelloya çağırma ---------------------------------------------------------------------------------

create function public.call_friend(p_code text, p_tag uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  if private.bond(u, x) is distinct from 'arkadas' then raise exception 'oyuncu_yok'; end if;
  if not exists (select from public.duels where code = p_code and owner = u and starts_at is null) then raise exception 'duello_yok'; end if;
  insert into private.invites (code, player) values (p_code, x) on conflict (code, player) do update set declined = false, at = now();
end $$;

create function public.decline_call(p_code text) returns void language sql security definer set search_path = '' as
$$ update private.invites set declined = true where code = p_code and player = auth.uid() $$;

/* Bekleme odası: hazır iki oyuncu buluşunca ortak başlangıç anını verir */
create or replace function public.room(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels; g public.games; r text;
begin
  select * into d from public.duels where code = lower(p_code) for update;
  if not found then raise exception 'duello_yok'; end if;
  update public.games set seen_at = now() where duel = d.code and player = u returning * into g;
  if not found then raise exception 'duello_yok'; end if;
  if g.finished_at is not null then raise exception 'oynandi'; end if;
  if g.tries >= 3 then raise exception 'hak_bitti'; end if;
  select p.name into r from public.games x join public.players p on p.id = x.player
    where x.duel = d.code and x.player <> u and x.started_at is null and x.seen_at > now() - interval '5 seconds' order by x.seen_at desc limit 1;
  if r is not null and d.starts_at is null then
    d.starts_at := now() + interval '3.5 seconds';
    update public.duels set starts_at = d.starts_at where code = d.code;
  end if;
  return jsonb_build_object('code', d.code, 'game', g.id, 'seed', d.seed, 'rival', r, 'in', extract(epoch from d.starts_at - now()),
    'declined', exists (select from private.invites i where i.code = d.code and i.declined) and d.owner = u,
    -- Beklemeden başlamış rakip
    'ahead', (select p.name from public.games x join public.players p on p.id = x.player where x.duel = d.code and x.player <> u and x.started_at is not null order by x.started_at limit 1));
end $$;

/* Oyun sürerken ve bitince: kendi skorunu bildirir, rakibinkini alır */
create or replace function public.duel_live(p_game uuid, p_total integer, p_shots integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); g public.games;
begin
  update public.games set seen_at = now(),
      live_total = case when finished_at is null then least(greatest(p_total, 0), 1000000) else total end,
      live_shots = least(greatest(p_shots, 0), 5)
    where id = p_game and player = u and mode = 'duello' returning * into g;
  if not found then raise exception 'oyun_yok'; end if;
  return jsonb_build_object('now', now(), 'next', (select next from public.duels where code = g.duel), 'rival', (
    select jsonb_build_object('name', p.name, 'tag', case when not p.guest then p.tag end, 'bond', private.bond(u, p.id), 'total', coalesce(x.total, x.live_total), 'shots', x.live_shots, 'done', x.total is not null, 'away', extract(epoch from now() - x.seen_at))
    from public.games x join public.players p on p.id = x.player
    where x.duel = g.duel and x.player <> u and x.started_at is not null
    order by (x.total is null and x.seen_at > now() - interval '20 seconds') desc, coalesce(x.total, x.live_total) desc limit 1));
end $$;

/* Girilen hesap misafirin oyunlarını, düellolarını ve adını devralır; misafir hesabı silinir */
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
  insert into public.players (id, name, guest) select u, name, guest from public.players where id = g
    on conflict (id) do update set name = excluded.name, guest = excluded.guest where players.guest;
  delete from auth.users where id = g and is_anonymous;
  return true;
end $$;

-- Yetkiler -----------------------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.leaders(text, text), public.view_duel(text), public.ping(uuid), public.hello(uuid), public.people() to anon, authenticated;
grant execute on function public.set_name(text), public.my_name(), public.delete_account(), public.start_game(text, integer, date), public.create_duel(), public.join_duel(text), public.start_duel(uuid), public.my_duels(),
  public.seek(boolean), public.stop_seek(), public.room(text), public.duel_live(uuid, integer, integer), public.rematch(text), public.make_transfer(), public.take_transfer(uuid),
  public.my_friends(), public.find_players(text), public.ask_friend(uuid), public.answer_friend(uuid, boolean), public.drop_friend(uuid), public.call_friend(text, uuid), public.decline_call(text) to authenticated;
grant execute on function public.game_to_judge(uuid, uuid), public.record_game(uuid, uuid, integer, integer, integer) to service_role;
