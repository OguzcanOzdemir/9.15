-- 9.15 çevrimiçi: misafir oyuncular, lider tablosu ve linkle düello.
-- Tablolar dışarıya kapalıdır; oyun yalnızca aşağıdaki işlevleri çağırır. Puanı tarayıcı değil,
-- atışları yeniden hesaplayan "finish" sunucu işlevi yazar.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 16),
  created_at timestamptz not null default now()
);

create table public.duels (
  code text primary key,
  seed integer not null,
  -- Kuran hesabını silerse ötekilerin düellosu durur
  owner uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index duels_owner on public.duels (owner, created_at desc);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  player uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('sonsuz', 'sure', 'gunluk', 'duello')),
  seed integer,
  day date,
  duel text references public.duels (code) on delete cascade,
  -- Düelloda oyuna kaç kez başlandığı
  tries integer not null default 0,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  total integer check (total >= 0),
  goals integer,
  shots integer,
  check ((mode = 'gunluk') = (day is not null)),
  check ((mode = 'duello') = (duel is not null)),
  check ((mode = 'gunluk') = (seed is null)),
  check ((finished_at is null) = (total is null))
);
create unique index games_duel on public.games (duel, player) where duel is not null;
create index games_player on public.games (player, created_at desc);
create index games_week on public.games (mode, finished_at desc) where total > 0;
create index games_day on public.games (day, total desc) where total > 0 and mode = 'gunluk';

alter table public.players enable row level security;
alter table public.duels enable row level security;
alter table public.games enable row level security;
revoke all on public.players, public.duels, public.games from public, anon, authenticated;

-- Yardımcılar --------------------------------------------------------------------------------------

create function private.today() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'Europe/Istanbul')::date $$;

/* Hafta pazartesi sabahı Türkiye saatiyle başlar */
create function private.week_start() returns timestamptz language sql stable set search_path = '' as
$$ select date_trunc('week', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul' $$;

create function private.need_user() returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'giris_gerek'; end if;
  return u;
end $$;

create function private.need_name(u uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.players where id = u) then raise exception 'ad_gerek'; end if;
end $$;

/* Herkesin gördüğü adlarda geçemeyecek sözler. whole: yalnızca tek başına kelimeyse sayılır ("klasik" geçsin) */
create table private.bad_words (word text primary key, whole boolean not null);
alter table private.bad_words enable row level security;
insert into private.bad_words values
  ('orospu', false), ('oruspu', false), ('siktir', false), ('sikerim', false), ('sikis', false), ('yarrak', false), ('yarak', true), ('amcik', false),
  ('amina', true), ('aminakoy', false), ('aminako', false), ('gavat', false), ('pezevenk', false), ('kahpe', false), ('ibne', false), ('fahise', false),
  ('sik', true), ('sikik', false), ('amk', true), ('aq', true), ('oc', true), ('pic', true), ('got', true), ('gotveren', false), ('dassak', false), ('tasak', false),
  ('fuck', false), ('bitch', false), ('nigger', false), ('nigga', false), ('whore', false), ('porno', false), ('hitler', false), ('nazi', true);

create function private.name_ok(n text) returns boolean language plpgsql stable set search_path = '' as $$
declare flat text := translate(lower(translate(n, 'İIÇĞÖŞÜçğıöşü', 'iicgosucgiosu')), '013457', 'oieast');
begin
  return not exists (
    select from private.bad_words b
    where case when b.whole then b.word = any (regexp_split_to_array(flat, '[^a-z]+')) or b.word = regexp_replace(flat, '[^a-z]', '', 'g')
          else position(b.word in regexp_replace(flat, '[^a-z]', '', 'g')) > 0 end);
end $$;

-- Hesap --------------------------------------------------------------------------------------------

create function public.set_name(p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.need_user();
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if n !~ '^[A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ ._-]{2,16}$' or n !~ '[A-Za-z0-9çğıöşüÇĞİÖŞÜ]' then raise exception 'ad_gecersiz'; end if;
  if not private.name_ok(n) then raise exception 'ad_uygunsuz'; end if;
  insert into public.players (id, name) values (u, n) on conflict (id) do update set name = excluded.name;
  return n;
end $$;

/* Ad, puanlar ve düello sonuçları hesapla birlikte silinir */
create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user();
begin
  delete from auth.users where id = u;
end $$;

-- Oyun ---------------------------------------------------------------------------------------------

/* Oyun başlarken çağrılır; süre buradan sayılır. Günün maçının tohumu günden bulunur. */
create function public.start_game(p_mode text, p_seed integer default null, p_day date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); g uuid;
begin
  if p_mode is null or p_mode not in ('sonsuz', 'sure', 'gunluk') then raise exception 'mod_yok'; end if;
  if p_mode = 'gunluk' then
    p_seed := null;
    -- Gece yarısını aşan maç dünün tablosuna yazılır
    if p_day is null or p_day not in (private.today(), private.today() - 1) then raise exception 'gun_gecti'; end if;
  else
    p_day := null;
    if p_seed is null then raise exception 'tohum_yok'; end if;
  end if;
  -- Bitirilmeyen oyunlar yer kaplamaz
  delete from public.games where player = u and mode <> 'duello' and finished_at is null and created_at < now() - interval '1 day';
  if (select count(*) from public.games where player = u and created_at > now() - interval '1 hour') >= 400 then raise exception 'cok_hizli'; end if;
  insert into public.games (player, mode, seed, day, started_at) values (u, p_mode, p_seed, p_day, now()) returning id into g;
  return g;
end $$;

/* Yalnızca sunucu işlevi: doğrulanacak oyunun bilgileri */
create function public.game_to_judge(p_game uuid, p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', mode, 'seed', coalesce(g.seed, d.seed), 'day', day, 'finished', finished_at is not null, 'total', total, 'elapsed', extract(epoch from now() - started_at))
  from public.games g left join public.duels d on d.code = g.duel
  where g.id = p_game and g.player = p_player and g.started_at is not null
$$;

/* Yalnızca sunucu işlevi: hesaplanmış puanı yazar ve sıralamadaki yeri döndürür */
create function public.record_game(p_game uuid, p_player uuid, p_total integer, p_goals integer, p_shots integer) returns jsonb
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
    select x.player from public.games x join public.players p on p.id = x.player
    where x.mode = g.mode and x.finished_at >= since and x.day is not distinct from g.day and x.player <> p_player
    group by x.player having max(x.total) > best) t;
  return jsonb_build_object('total', g.total, 'best', best, 'rank', above + 1);
end $$;

-- Lider tablosu ------------------------------------------------------------------------------------

/* p_period: hafta | tum. Günün maçı hep bugünü gösterir. Adını yazmayan listede görünmez. */
create function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (g.player) g.player, g.total, g.goals, g.finished_at from public.games g
    where g.mode = p_mode and p_mode <> 'duello' and g.total > 0
      and case when p_mode = 'gunluk' then g.day = private.today() when p_period = 'tum' then true else g.finished_at >= private.week_start() end
    order by g.player, g.total desc, g.finished_at
  ), ranked as (
    select b.player, p.name, b.total, b.goals, rank() over (order by b.total desc) as rank, row_number() over (order by b.total desc, b.finished_at) as n
    from best b join public.players p on p.id = b.player
  ), shown as (
    select * from ranked where n <= 50 or player = auth.uid()
  )
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'total', total, 'goals', goals, 'me', player is not distinct from auth.uid()) order by n) from shown), '[]'))
$$;

-- Düello -------------------------------------------------------------------------------------------

/* Yeni düello kurar ve kuranı ilk oyuncu yapar */
create function public.create_duel() returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.need_user();
  abc constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  c text; s integer; g uuid;
begin
  perform private.need_name(u);
  if (select count(*) from public.duels where owner = u and created_at > now() - interval '1 day') >= 60 then raise exception 'cok_hizli'; end if;
  loop
    select string_agg(substr(abc, 1 + (get_byte(b, i) % 31), 1), '') into c from (select extensions.gen_random_bytes(7) b) r, generate_series(0, 6) i;
    exit when not exists (select from public.duels where code = c);
  end loop;
  s := floor(random() * 2147483647)::integer;
  insert into public.duels (code, seed, owner) values (c, s, u);
  insert into public.games (player, mode, duel, seed) values (u, 'duello', c, s) returning id into g;
  return jsonb_build_object('code', c, 'game', g, 'seed', s);
end $$;

/* Linkle gelen oyuncuyu düelloya katar. Yarıda kalan oyun üç kereye kadar baştan başlar. */
create function public.join_duel(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels; g public.games;
begin
  perform private.need_name(u);
  select * into d from public.duels where code = lower(p_code) for share;
  if not found then raise exception 'duello_yok'; end if;
  select * into g from public.games where duel = d.code and player = u;
  if not found then
    if (select count(*) from public.games where duel = d.code) >= 100 then raise exception 'duello_dolu'; end if;
    insert into public.games (player, mode, duel, seed) values (u, 'duello', d.code, d.seed) on conflict do nothing;
    select * into g from public.games where duel = d.code and player = u;
  end if;
  if g.finished_at is not null then raise exception 'oynandi'; end if;
  if g.tries >= 3 then raise exception 'hak_bitti'; end if;
  return jsonb_build_object('code', d.code, 'game', g.id, 'seed', d.seed);
end $$;

create function public.start_duel(p_game uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user();
begin
  update public.games set started_at = now(), tries = tries + 1
    where id = p_game and player = u and mode = 'duello' and finished_at is null and tries < 3;
  if not found then raise exception 'hak_bitti'; end if;
  return p_game;
end $$;

create function public.view_duel(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', d.code,
    'owner', o.name,
    'mine', coalesce(d.owner = auth.uid(), false),
    'left', 3 - coalesce((select g.tries from public.games g where g.duel = d.code and g.player = auth.uid()), 0),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('rank', r.rank, 'name', r.name, 'total', r.total, 'goals', r.goals, 'me', r.player is not distinct from auth.uid()) order by r.total desc, r.finished_at)
      from (select g.*, p.name, rank() over (order by g.total desc) from public.games g join public.players p on p.id = g.player where g.duel = d.code and g.total is not null) r), '[]'))
  from public.duels d left join public.players o on o.id = d.owner
  where d.code = lower(p_code)
$$;

/* Oyuncunun son düelloları; fresh: kendisi oynadıktan sonra gelen en yeni sonuç */
create function public.my_duels() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.at desc), '[]') from (
    select g.duel as code, o.name as owner, g.total,
      1 + (select count(*) from public.games x join public.players p on p.id = x.player where x.duel = g.duel and x.total > coalesce(g.total, -1) and x.player <> g.player) as rank,
      (select count(*) from public.games x join public.players p on p.id = x.player where x.duel = g.duel and x.total is not null) as players,
      (select jsonb_build_object('name', p.name, 'total', x.total) from public.games x join public.players p on p.id = x.player
        where x.duel = g.duel and x.total is not null and x.player <> g.player order by x.total desc, x.finished_at limit 1) as rival,
      (select max(x.finished_at) from public.games x where x.duel = g.duel and x.player <> g.player and x.finished_at > g.finished_at) as fresh,
      greatest(g.created_at, (select max(x.finished_at) from public.games x where x.duel = g.duel)) as at
    from public.games g join public.duels d on d.code = g.duel left join public.players o on o.id = d.owner
    where g.player = auth.uid() and g.mode = 'duello'
    order by at desc limit 15) t
$$;

-- Yetkiler: tarayıcı yalnızca bunları çağırabilir ---------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.leaders(text, text), public.view_duel(text) to anon, authenticated;
grant execute on function public.set_name(text), public.delete_account(), public.start_game(text, integer, date), public.create_duel(), public.join_duel(text), public.start_duel(uuid), public.my_duels() to authenticated;
grant execute on function public.game_to_judge(uuid, uuid), public.record_game(uuid, uuid, integer, integer, integer) to service_role;
