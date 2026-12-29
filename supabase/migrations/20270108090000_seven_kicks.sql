-- Düello: iki oyuncu aynı yedi frikiği atar -------------------------------------------------------

/* kicks: maçın vuruş sayısı. Bundan önce kurulan maçlar on vuruşla biter. */
alter table public.duels add column kicks smallint not null default 10;
alter table public.duels alter column kicks set default 14;
alter table private.kicks drop constraint kicks_n_check, add constraint kicks_n_check check (n between 0 and 13);

create or replace function private.duel_over(d public.duels) returns boolean language sql immutable set search_path = '' as
$$ select d.turn_at is not null and (d.kick >= d.kicks or d.left_by is not null) $$;

/* Beş frikikle çalışan açık sayfalar yeni maça giremez, yenilenmesi istenir; süren maçları biter */
delete from private.queue;
alter function public.duel_seek(boolean) rename to duel_find;
alter function public.duel_open() rename to duel_new;
alter function public.duel_join(text) rename to duel_enter;
alter function public.duel_again(text) rename to duel_next;
create function public.duel_seek(p_fresh boolean default false) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.duel_open() returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.duel_join(p_code text) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
create function public.duel_again(p_code text) returns jsonb language sql security definer set search_path = '' as $$ select private.old_page() $$;
revoke execute on function public.duel_seek(boolean), public.duel_open(), public.duel_join(text), public.duel_again(text) from public, anon;
grant execute on function public.duel_seek(boolean), public.duel_open(), public.duel_join(text), public.duel_again(text) to authenticated;

create or replace function public.duel_enter(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels;
begin
  perform private.need_name(u);
  select * into d from public.duels where code = lower(p_code) for share;
  if not found then raise exception 'duello_yok'; end if;
  -- Eski sayıda vuruşla kurulan maç yeni sayfada oynanamaz
  if private.duel_closed(d, u) or d.kicks <> 14 then raise exception 'duello_dolu'; end if;
  if (select count(*) from public.games where duel = d.code) >= 100 then raise exception 'duello_dolu'; end if;
  perform private.seat(d.code, u);
  return (select jsonb_build_object('code', d.code, 'game', id, 'seed', seed) from public.games where duel = d.code and player = u);
end $$;

create or replace function public.duel_turn(p_game uuid, p_from integer, p_n integer default null, p_shot jsonb default null) returns jsonb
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
      update public.duels set kick = kicks where code = d.code returning * into d;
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

create or replace function public.game_to_judge(p_game uuid, p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', mode, 'seed', coalesce(g.seed, d.seed), 'day', day, 'finished', finished_at is not null, 'total', total, 'elapsed', extract(epoch from now() - started_at))
    || case when d.turn_at is null then '{}' else jsonb_build_object('over', private.duel_over(d), 'sides', (
      select jsonb_agg(jsonb_build_object('player', s.id, 'shots', (
        select jsonb_agg(k.shot order by i) from generate_series(0, d.kicks - 1) i left join private.kicks k on k.duel = d.code and k.n = i where private.kicker(d, i) = s.id)))
      from (values (d.a), (d.b)) s (id) where s.id is not null)) end
  from public.games g left join public.duels d on d.code = g.duel
  where g.id = p_game and g.player = p_player and g.started_at is not null
$$;

create or replace function public.record_duel(p_game uuid, p_player uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.duels;
begin
  -- İki oyuncunun isteği aynı anda gelir
  select x.* into d from public.duels x join public.games y on y.duel = x.code where y.id = p_game and y.player = p_player for update of x;
  with r as (select * from jsonb_to_recordset(p_rows) x (player uuid, total integer, goals integer))
  update public.games g set finished_at = now(), total = r.total, goals = r.goals, shots = d.kicks / 2,
      -- Rakibi hesabını silip giden kazanmış sayılır
      result = case when d.left_by = r.player then -1 when d.left_by is not null then 1 else coalesce(sign(r.total - (select y.total from r y where y.player <> r.player)), 1) end
    from r where g.duel = d.code and g.player = r.player and g.finished_at is null;
  -- İki telefon da aynı sonucu göstersin diye rakibin puanı da buradan gider
  return (select jsonb_build_object('total', g.total, 'duel', d.code, 'foe', (
      select x.total from public.games x where x.duel = d.code and x.player <> p_player and x.player in (d.a, d.b)))
    from public.games g where g.id = p_game);
end $$;

-- Şu an oynayanlar ---------------------------------------------------------------------------------

/* play: sayfa oyunun içinde. Oynayan da çevrim içidir, listede "Şu an oynuyor" yazar. */
alter table private.online add column play boolean not null default false;

drop function public.hello(uuid);
create function public.hello(p_id uuid, p_play boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid()); m boolean := private.is_member(auth.uid());
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id, player, play) values (p_id, u, coalesce(p_play, false))
      on conflict (id) do update set seen_at = now(), player = excluded.player, play = excluded.play;
  end if;
  delete from private.online where seen_at < now() - interval '3 minutes';
  update public.players set seen_at = now() where id = u and seen_at < now() - interval '1 minute';
  return jsonb_build_object(
    'online', private.online_count(),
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
revoke execute on function public.hello(uuid, boolean) from public;
grant execute on function public.hello(uuid, boolean) to anon, authenticated;

create or replace function private.card(u uuid, p public.players) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('tag', p.tag, 'name', p.name, 'on', private.is_on(p.id), 'me', p.id is not distinct from u, 'bond', private.bond(u, p.id), 'guest', not private.is_member(p.id),
    'play', exists (select from private.online o where o.player = p.id and o.play and o.seen_at > now() - interval '50 seconds'),
    'best', (select max(g.total) from public.games g where g.player = p.id and g.mode = 'sonsuz'))
$$;

create or replace function public.players(p_skip integer default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  with l as materialized (select p.id, p.name, p.seen_at, private.is_on(p.id) as here from public.players p where private.listed(auth.uid(), p)),
  near as (select l.*, row_number() over (order by l.id = auth.uid() desc nulls last, private.bond(auth.uid(), l.id) = 'arkadas' desc nulls last, private.fold(l.name)) as n from l where l.here and p_skip = 0),
  far as (select l.* from l where not l.here order by l.seen_at desc, l.id offset greatest(p_skip, 0) limit 50)
  select jsonb_build_object(
    'online', private.online_count(),
    'playing', (select count(distinct coalesce(player, id)) from private.online where play and seen_at > now() - interval '50 seconds'),
    'named', (select count(*) from l where here),
    'total', (select count(*) from l),
    'near', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.n) from near x join public.players p on p.id = x.id where x.n <= 100), '[]'),
    'far', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.seen_at desc, x.id) from far x join public.players p on p.id = x.id), '[]'))
$$;
