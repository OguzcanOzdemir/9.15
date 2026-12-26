-- Canlı düello, çevrim içi sayısı ve misafir puanlarının Google ya da Apple hesabına taşınması.

-- guest: adını kendisi yazmadı, "Misafir 1234" gibi bir ad verildi. Düelloda görünür, lider tablosuna girmez.
alter table public.players add column guest boolean not null default false;
-- starts_at: iki oyuncu da hazır olunca belirlenen ortak başlangıç. next: rövanşın kodu
alter table public.duels add column starts_at timestamptz, add column next text references public.duels (code) on delete set null;
create index duels_next on public.duels (next) where next is not null;
-- Canlı skor yalnızca rakibin ekranı içindir, sonucu belirlemez
alter table public.games add column live_total integer not null default 0, add column live_shots integer not null default 0, add column seen_at timestamptz;

create table private.online (id uuid primary key, seen_at timestamptz not null default now());
create index online_seen on private.online (seen_at);
create table private.queue (
  player uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  duel text references public.duels (code) on delete cascade
);
create index queue_duel on private.queue (duel);
create table private.transfers (
  token uuid primary key default gen_random_uuid(),
  player uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index transfers_player on private.transfers (player);
alter table private.online enable row level security;
alter table private.queue enable row level security;
alter table private.transfers enable row level security;

-- Ad -----------------------------------------------------------------------------------------------

/* Düello için ad sorulmaz: adı olmayana misafir adı verilir */
create or replace function private.need_name(u uuid) returns void language plpgsql volatile set search_path = '' as $$
begin
  insert into public.players (id, name, guest) values (u, 'Misafir ' || (1000 + floor(random() * 9000))::integer, true) on conflict (id) do nothing;
end $$;

create or replace function public.set_name(p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.need_user();
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if n !~ '^[A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ ._-]{2,16}$' or n !~ '[A-Za-z0-9çğıöşüÇĞİÖŞÜ]' then raise exception 'ad_gecersiz'; end if;
  if not private.name_ok(n) then raise exception 'ad_uygunsuz'; end if;
  insert into public.players (id, name) values (u, n) on conflict (id) do update set name = excluded.name, guest = false;
  return n;
end $$;

/* Oyuncunun kendi yazdığı ad; yazmadıysa null */
create function public.my_name() returns text language sql stable security definer set search_path = '' as
$$ select name from public.players where id = auth.uid() and not guest $$;

create or replace function public.record_game(p_game uuid, p_player uuid, p_total integer, p_goals integer, p_shots integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; since timestamptz; best integer; above integer;
begin
  update public.games set finished_at = now(), total = p_total, goals = p_goals, shots = p_shots
    where id = p_game and player = p_player and started_at is not null and finished_at is null;
  -- Yanıtı kaybolan istek yinelenirse aynı sonucu alır
  select * into g from public.games where id = p_game and player = p_player;
  if g.total is null then raise exception 'oyun_yok'; end if;
  if g.mode = 'duello' then return jsonb_build_object('total', g.total, 'duel', g.duel); end if;
  since := case when g.mode = 'gunluk' then '-infinity' else private.week_start() end;
  select max(total) into best from public.games where player = p_player and mode = g.mode and finished_at >= since and day is not distinct from g.day;
  select count(*) into above from (
    select x.player from public.games x join public.players p on p.id = x.player and not p.guest
    where x.mode = g.mode and x.finished_at >= since and x.day is not distinct from g.day and x.player <> p_player
    group by x.player having max(x.total) > best) t;
  return jsonb_build_object('total', g.total, 'best', best, 'rank', above + 1);
end $$;

create or replace function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (g.player) g.player, g.total, g.goals, g.finished_at from public.games g
    where g.mode = p_mode and p_mode <> 'duello' and g.total > 0
      and case when p_mode = 'gunluk' then g.day = private.today() when p_period = 'tum' then true else g.finished_at >= private.week_start() end
    order by g.player, g.total desc, g.finished_at
  ), ranked as (
    select b.player, p.name, b.total, b.goals, rank() over (order by b.total desc) as rank, row_number() over (order by b.total desc, b.finished_at) as n
    from best b join public.players p on p.id = b.player and not p.guest
  ), shown as (
    select * from ranked where n <= 50 or player = auth.uid()
  )
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'total', total, 'goals', goals, 'me', player is not distinct from auth.uid()) order by n) from shown), '[]'))
$$;

-- Çevrim içi ---------------------------------------------------------------------------------------

/* Açık sayfa 20 saniyede bir haber verir; kimlik sayfanın kendi ürettiği rastgele sayıdır, hesap gerekmez */
create function public.ping(p_id uuid) returns integer language plpgsql security definer set search_path = '' as $$
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id) values (p_id) on conflict (id) do update set seen_at = now();
  end if;
  delete from private.online where seen_at < now() - interval '3 minutes';
  return greatest(1, (select count(*) from private.online where seen_at > now() - interval '50 seconds'));
end $$;

-- Canlı düello -------------------------------------------------------------------------------------

create function private.open_duel(u uuid) returns text language plpgsql set search_path = '' as $$
declare abc constant text := 'abcdefghjkmnpqrstuvwxyz23456789'; c text;
begin
  loop
    select string_agg(substr(abc, 1 + (get_byte(b, i) % 31), 1), '') into c from (select extensions.gen_random_bytes(7) b) r, generate_series(0, 6) i;
    exit when not exists (select from public.duels where code = c);
  end loop;
  insert into public.duels (code, seed, owner) values (c, floor(random() * 2147483647)::integer, u);
  return c;
end $$;

create function private.seat(c text, u uuid) returns void language sql set search_path = '' as $$
  insert into public.games (player, mode, duel, seed) select u, 'duello', code, seed from public.duels where code = c on conflict do nothing
$$;

/* Rakip arar. p_fresh: yeni arama. Eşleşince düellonun kodunu, yoksa null döndürür; saniyede bir çağrılır. */
create function public.seek(p_fresh boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); mine text; other uuid; c text;
begin
  perform private.need_name(u);
  -- Aynı anda arayanlar sırayla bakar; iki kişi birbirini iki ayrı düelloya çekmez
  perform pg_advisory_xact_lock(915);
  delete from private.queue where seen_at < now() - interval '30 seconds' or (p_fresh and player = u);
  select duel into mine from private.queue where player = u;
  if mine is not null then return mine; end if;
  if p_fresh and (select count(*) from public.games where player = u and mode = 'duello' and created_at > now() - interval '1 hour') >= 120 then raise exception 'cok_hizli'; end if;
  select player into other from private.queue where player <> u and duel is null and seen_at > now() - interval '5 seconds' order by since limit 1;
  if other is not null then
    c := private.open_duel(null);
    perform private.seat(c, u), private.seat(c, other);
    update private.queue set duel = c where player = other;
  end if;
  insert into private.queue (player, duel) values (u, c) on conflict (player) do update set seen_at = now(), duel = excluded.duel;
  return c;
end $$;

create function public.stop_seek() returns void language sql security definer set search_path = '' as
$$ delete from private.queue where player = auth.uid() $$;

/* Bekleme odası: hazır iki oyuncu buluşunca ortak başlangıç anını verir */
create function public.room(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    -- Beklemeden başlamış rakip
    'ahead', (select p.name from public.games x join public.players p on p.id = x.player where x.duel = d.code and x.player <> u and x.started_at is not null order by x.started_at limit 1));
end $$;

/* Oyun sürerken ve bitince: kendi skorunu bildirir, rakibinkini alır */
create function public.duel_live(p_game uuid, p_total integer, p_shots integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); g public.games;
begin
  update public.games set seen_at = now(),
      live_total = case when finished_at is null then least(greatest(p_total, 0), 1000000) else total end,
      live_shots = least(greatest(p_shots, 0), 5)
    where id = p_game and player = u and mode = 'duello' returning * into g;
  if not found then raise exception 'oyun_yok'; end if;
  return jsonb_build_object('now', now(), 'next', (select next from public.duels where code = g.duel), 'rival', (
    select jsonb_build_object('name', p.name, 'total', coalesce(x.total, x.live_total), 'shots', x.live_shots, 'done', x.total is not null, 'away', extract(epoch from now() - x.seen_at))
    from public.games x join public.players p on p.id = x.player
    where x.duel = g.duel and x.player <> u and x.started_at is not null
    order by (x.total is null and x.seen_at > now() - interval '20 seconds') desc, coalesce(x.total, x.live_total) desc limit 1));
end $$;

/* Rövanş: ilk isteyen yeni düelloyu açar, öteki aynı odaya girer */
create function public.rematch(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels;
begin
  select * into d from public.duels where code = lower(p_code) for update;
  if not found or not exists (select from public.games where duel = d.code and player = u) then raise exception 'duello_yok'; end if;
  if d.next is null then
    d.next := private.open_duel(u);
    update public.duels set next = d.next where code = d.code;
  end if;
  perform private.seat(d.next, u);
  return d.next;
end $$;

create or replace function public.create_duel() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); c text;
begin
  perform private.need_name(u);
  if (select count(*) from public.duels where owner = u and created_at > now() - interval '1 day') >= 120 then raise exception 'cok_hizli'; end if;
  c := private.open_duel(u);
  perform private.seat(c, u);
  return (select jsonb_build_object('code', c, 'game', id, 'seed', seed) from public.games where duel = c and player = u);
end $$;

-- Giriş --------------------------------------------------------------------------------------------

/* Misafir, Google ya da Apple ile girmeden önce tek kullanımlık bir taşıma anahtarı alır */
create function public.make_transfer() returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); t uuid;
begin
  if not exists (select from auth.users where id = u and is_anonymous) then raise exception 'misafir_degil'; end if;
  delete from private.transfers where player = u or created_at < now() - interval '1 hour';
  insert into private.transfers (player) values (u) returning token into t;
  return t;
end $$;

/* Girilen hesap misafirin oyunlarını, düellolarını ve adını devralır; misafir hesabı silinir */
create function public.take_transfer(p_token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); g uuid;
begin
  delete from private.transfers where token = p_token and created_at > now() - interval '1 hour' returning player into g;
  if g is null or g = u then return false; end if;
  delete from public.games x where x.player = g and x.duel is not null and exists (select from public.games y where y.duel = x.duel and y.player = u);
  update public.games set player = u where player = g;
  update public.duels set owner = u where owner = g;
  insert into public.players (id, name, guest) select u, name, guest from public.players where id = g
    on conflict (id) do update set name = excluded.name, guest = excluded.guest where players.guest;
  delete from auth.users where id = g and is_anonymous;
  return true;
end $$;

-- Yetkiler -----------------------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.leaders(text, text), public.view_duel(text), public.ping(uuid) to anon, authenticated;
grant execute on function public.set_name(text), public.my_name(), public.delete_account(), public.start_game(text, integer, date), public.create_duel(), public.join_duel(text), public.start_duel(uuid), public.my_duels(),
  public.seek(boolean), public.stop_seek(), public.room(text), public.duel_live(uuid, integer, integer), public.rematch(text), public.make_transfer(), public.take_transfer(uuid) to authenticated;
grant execute on function public.game_to_judge(uuid, uuid), public.record_game(uuid, uuid, integer, integer, integer) to service_role;
