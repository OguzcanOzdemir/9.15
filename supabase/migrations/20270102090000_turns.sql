-- Sıralı düello: iki oyuncu aynı beş frikiği sırayla atar, öteki izler. Sırayı ve vuruşları sunucu tutar;
-- puan da bu vuruşlardan hesaplanır, oyuncunun gönderdiği listeden değil.

-- a ilk turu, b ikinci turu açar; tur değiştikçe başlayan da değişir. kick: sıradaki vuruş, 10 olunca maç biter.
-- left_by: maçı yarıda bırakan ya da bağlantısı kopan oyuncu; puanı ne olursa olsun yenilir.
alter table public.duels
  add column a uuid references auth.users (id) on delete set null,
  add column b uuid references auth.users (id) on delete set null,
  add column kick smallint not null default 0,
  add column turn_at timestamptz,
  add column left_by uuid references auth.users (id) on delete set null;
-- look: rakibin ekranında giyeceği forma ve görünüş. here_at: kesintisiz bağlı olduğu sürenin başı
alter table public.games add column look jsonb, add column here_at timestamptz;

/* shot null: süresi doldu, vurmadı */
create table private.kicks (
  duel text not null references public.duels (code) on delete cascade,
  n smallint not null check (n between 0 and 9),
  shot jsonb,
  primary key (duel, n)
);
alter table private.kicks enable row level security;
revoke all on private.kicks from public, anon, authenticated;

/* n. vuruşu kim yapar: A B, B A, A B, B A, A B */
create function private.kicker(d public.duels, n integer) returns uuid language sql immutable set search_path = '' as
$$ select case when (n / 2 + n) % 2 = 0 then d.a else d.b end $$;

/* Maç bitti: on vuruş yapıldı ya da biri çıktı */
create function private.duel_over(d public.duels) returns boolean language sql immutable set search_path = '' as
$$ select d.turn_at is not null and (d.kick >= 10 or d.left_by is not null) $$;

/* Eski düzende arkadaşı oynadıktan sonra kalan düello artık oynanamaz */
create function private.duel_closed(d public.duels, u uuid) returns boolean language sql stable set search_path = '' as $$
  select case when d.turn_at is null then exists (select from public.games where duel = d.code and started_at is not null)
    else private.duel_over(d) or u is null or u not in (coalesce(d.a, d.b), coalesce(d.b, d.a)) end
$$;

-- Eşleşme ------------------------------------------------------------------------------------------

alter function public.seek(boolean) rename to duel_seek;
alter function public.create_duel() rename to duel_open;
alter function public.rematch(text) rename to duel_again;

create function public.duel_join(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels;
begin
  perform private.need_name(u);
  select * into d from public.duels where code = lower(p_code) for share;
  if not found then raise exception 'duello_yok'; end if;
  if private.duel_closed(d, u) then raise exception 'duello_dolu'; end if;
  if (select count(*) from public.games where duel = d.code) >= 100 then raise exception 'duello_dolu'; end if;
  perform private.seat(d.code, u);
  return (select jsonb_build_object('code', d.code, 'game', id, 'seed', seed) from public.games where duel = d.code and player = u);
end $$;

/* Bekleme odası. İki kişi aynı anda buradaysa maç kurulur: kimin başlayacağı kurayla belli olur, ikisi ortak anda başlar.
   Maç sürerken yeniden girilirse kaldığı yerden sürer. */
create function public.duel_room(p_code text, p_look jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels; g public.games; r uuid;
begin
  select * into d from public.duels where code = lower(p_code) for update;
  if not found then raise exception 'duello_yok'; end if;
  if private.duel_closed(d, u) then raise exception 'duello_dolu'; end if;
  update public.games set seen_at = now(), look = case when jsonb_typeof(p_look) = 'object' and length(p_look::text) < 1000 then p_look else look end
    where duel = d.code and player = u returning * into g;
  if not found then raise exception 'duello_yok'; end if;
  if d.turn_at is null then
    select player into r from public.games where duel = d.code and player <> u and seen_at > now() - interval '5 seconds' order by seen_at desc limit 1;
    if r is not null then
      if random() < 0.5 then d.a := u; d.b := r; else d.a := r; d.b := u; end if;
      d.starts_at := now() + interval '3.5 seconds';
      update public.duels set a = d.a, b = d.b, starts_at = d.starts_at, turn_at = d.starts_at where code = d.code;
      update public.games set started_at = now(), here_at = now() where duel = d.code and player in (u, r);
    end if;
  else r := case when u = d.a then d.b else d.a end;
  end if;
  return jsonb_build_object('code', d.code, 'game', g.id, 'seed', d.seed,
    'rival', (select name from public.players where id = r), 'look', (select look from public.games where duel = d.code and player = r),
    'first', coalesce(u = d.a, false), 'in', case when r is not null then extract(epoch from d.starts_at - now()) end,
    'declined', d.owner = u and exists (select from private.invites i where i.code = d.code and i.declined));
end $$;

-- Maç ----------------------------------------------------------------------------------------------

/* Maçın nabzı. Bağlı olduğunu bildirir, varsa vuruşunu bırakır (p_n kaçıncı vuruş, p_shot null ise süresi doldu),
   p_from ve sonrasındaki vuruşları alır. Yinelenen istek aynı yanıtı alır, vuruş iki kez sayılmaz. */
create function public.duel_turn(p_game uuid, p_from integer, p_n integer default null, p_shot jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels; g public.games; foe uuid; seen timestamptz;
begin
  select x.* into d from public.duels x join public.games y on y.duel = x.code where y.id = p_game and y.player = u for update of x;
  if not found or d.turn_at is null then raise exception 'oyun_yok'; end if;
  if u is distinct from d.a and u is distinct from d.b then raise exception 'duello_dolu'; end if;
  foe := case when u = d.a then d.b else d.a end;
  update public.games set here_at = case when here_at is null or seen_at < now() - interval '6 seconds' then now() else here_at end, seen_at = now()
    where id = p_game returning * into g;
  select x.seen_at into seen from public.games x where x.duel = d.code and x.player = foe;
  if not private.duel_over(d) then
    if p_n = d.kick and private.kicker(d, p_n) = u then
      if jsonb_typeof(p_shot) = 'null' then p_shot := null; end if;
      if p_shot is not null and (jsonb_typeof(p_shot) <> 'array' or length(p_shot::text) > 300) then raise exception 'bozuk'; end if;
      insert into private.kicks (duel, n, shot) values (d.code, d.kick, p_shot);
      update public.duels set kick = kick + 1, turn_at = now() where code = d.code returning * into d;
    -- Rakip hesabını sildi
    elsif foe is null then
      update public.duels set kick = 10 where code = d.code returning * into d;
    -- Rakip 15 saniyedir yok; bu sürede oyuncunun kendi bağlantısı kopmadıysa maçı o alır
    elsif now() - greatest(seen, g.here_at, d.starts_at) > interval '15 seconds' then
      update public.duels set left_by = foe where code = d.code returning * into d;
    -- Sırası gelen bağlı ama vurmuyor: kendi ekranındaki süre çoktan doldu
    elsif now() - d.turn_at > interval '45 seconds' then
      insert into private.kicks (duel, n) values (d.code, d.kick);
      update public.duels set kick = kick + 1, turn_at = now() where code = d.code returning * into d;
    end if;
  end if;
  return jsonb_build_object('now', now(), 'kick', d.kick, 'first', u = d.a, 'over', private.duel_over(d), 'next', d.next,
    'left', case d.left_by when u then 'ben' when foe then 'o' end,
    'shots', (select coalesce(jsonb_agg(shot order by n), '[]') from private.kicks where duel = d.code and n >= p_from),
    'rival', (select jsonb_build_object('name', p.name, 'tag', case when not p.guest then p.tag end, 'bond', private.bond(u, p.id), 'away', extract(epoch from now() - seen)) from public.players p where p.id = foe));
end $$;

create function public.duel_leave(p_game uuid) returns void language sql security definer set search_path = '' as $$
  update public.duels d set left_by = auth.uid() from public.games g
    where g.id = p_game and g.player = auth.uid() and d.code = g.duel and d.turn_at is not null and not private.duel_over(d) and auth.uid() in (d.a, d.b)
$$;

/* Yalnızca sunucu işlevi: doğrulanacak oyunun bilgileri. Sıralı düelloda sides iki oyuncunun sunucudaki vuruşlarıdır. */
create or replace function public.game_to_judge(p_game uuid, p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', mode, 'seed', coalesce(g.seed, d.seed), 'day', day, 'finished', finished_at is not null, 'total', total, 'elapsed', extract(epoch from now() - started_at))
    || case when d.turn_at is null then '{}' else jsonb_build_object('over', private.duel_over(d), 'sides', (
      select jsonb_agg(jsonb_build_object('player', s.id, 'shots', (
        select jsonb_agg(k.shot order by i) from generate_series(0, 9) i left join private.kicks k on k.duel = d.code and k.n = i where private.kicker(d, i) = s.id)))
      from (values (d.a), (d.b)) s (id) where s.id is not null)) end
  from public.games g left join public.duels d on d.code = g.duel
  where g.id = p_game and g.player = p_player and g.started_at is not null
$$;

/* Yalnızca sunucu işlevi: biten düellonun iki puanını birden yazar; biri sayfayı kapatsa da ötekinin sonucu tamdır */
create function public.record_duel(p_game uuid, p_player uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  select duel into c from public.games where id = p_game and player = p_player;
  -- İki oyuncunun isteği aynı anda gelir
  perform from public.duels where code = c for update;
  update public.games g set finished_at = now(), total = r.total, goals = r.goals, shots = 5
    from jsonb_to_recordset(p_rows) r (player uuid, total integer, goals integer)
    where g.duel = c and g.player = r.player and g.finished_at is null;
  -- İki telefon da aynı sonucu göstersin diye rakibin puanı da buradan gider
  return (select jsonb_build_object('total', g.total, 'duel', c, 'foe', (
      select x.total from public.games x join public.duels d on d.code = x.duel where x.duel = c and x.player <> p_player and x.player in (d.a, d.b)))
    from public.games g where g.id = p_game);
end $$;

-- Sonuçlar -----------------------------------------------------------------------------------------

/* left: oynanabilir mi (eski sürüm sayı bekler). out: maçı yarıda bıraktı, puanı yetse de yenildi */
create or replace function public.view_duel(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', d.code,
    'owner', o.name,
    'mine', coalesce(d.owner = auth.uid(), false),
    'left', case when private.duel_closed(d, auth.uid()) then 0 else 3 end,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('rank', r.rank, 'name', r.name, 'total', r.total, 'goals', r.goals, 'out', r.out, 'me', r.player is not distinct from auth.uid()) order by r.rank, r.finished_at)
      from (select g.*, p.name, g.player is not distinct from d.left_by as out, rank() over (order by g.player is not distinct from d.left_by, g.total desc) from public.games g join public.players p on p.id = g.player where g.duel = d.code and g.total is not null) r), '[]'))
  from public.duels d left join public.players o on o.id = d.owner
  where d.code = lower(p_code)
$$;

create or replace function public.my_duels() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.at desc), '[]') from (
    select g.duel as code, o.name as owner, g.total, d.left_by is not distinct from g.player as out,
      1 + (select count(*) from public.games x join public.players p on p.id = x.player where x.duel = g.duel and x.total is not null and x.player <> g.player
        and case when d.left_by is null then x.total > coalesce(g.total, -1) else d.left_by = g.player end) as rank,
      (select count(*) from public.games x join public.players p on p.id = x.player where x.duel = g.duel and x.total is not null) as players,
      (select jsonb_build_object('name', p.name, 'total', x.total, 'out', d.left_by is not distinct from x.player) from public.games x join public.players p on p.id = x.player
        where x.duel = g.duel and x.total is not null and x.player <> g.player order by x.total desc, x.finished_at limit 1) as rival,
      -- Sıralı maçın iki sonucu birlikte yazılır, sonradan haber gelmez
      (select max(x.finished_at) from public.games x where x.duel = g.duel and x.player <> g.player and x.finished_at > g.finished_at) as fresh,
      greatest(g.created_at, (select max(x.finished_at) from public.games x where x.duel = g.duel)) as at
    from public.games g join public.duels d on d.code = g.duel left join public.players o on o.id = d.owner
    where g.player = auth.uid() and g.mode = 'duello'
    order by at desc limit 15) t
$$;

-- Önceki sürüm -------------------------------------------------------------------------------------

-- Eski sayfa açık kalmışsa iki sürüm eşleşip birbirini beklemesin; "sayfayı yenile" yazısını görür
drop function public.start_duel(uuid), public.duel_live(uuid, integer, integer), public.room(text), public.join_duel(text);
create function private.old_page() returns jsonb language plpgsql set search_path = '' as $$ begin raise exception 'surum'; end $$;
create function public.seek(p_fresh boolean default false) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.create_duel() returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.join_duel(p_code text) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.rematch(p_code text) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;

revoke execute on function private.kicker(public.duels, integer), private.duel_over(public.duels), private.duel_closed(public.duels, uuid), private.old_page(),
  public.duel_join(text), public.duel_room(text, jsonb), public.duel_turn(uuid, integer, integer, jsonb), public.duel_leave(uuid), public.record_duel(uuid, uuid, jsonb),
  public.seek(boolean), public.create_duel(), public.join_duel(text), public.rematch(text) from public, anon, authenticated;
grant execute on function public.duel_join(text), public.duel_room(text, jsonb), public.duel_turn(uuid, integer, integer, jsonb), public.duel_leave(uuid),
  public.seek(boolean), public.create_duel(), public.join_duel(text), public.rematch(text) to authenticated;
grant execute on function public.record_duel(uuid, uuid, jsonb) to service_role;
