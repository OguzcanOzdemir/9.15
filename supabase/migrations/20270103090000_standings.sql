-- Düello tablosu (kim kaç maç yaptı, kaç kazandı, kaç kaybetti), sıfırlanan tabloda önceki dönemin birincisi,
-- listelerde misafir hesapların ayırt edilmesi ve telefonun kendi kimliğini sunucuyla karşılaştırması.

-- Sonuçlar -----------------------------------------------------------------------------------------

-- Düellonun bu oyuncu için sonucu: 1 kazandı, 0 berabere, -1 kaybetti. Rakip hesabını silse de kalır.
alter table public.games add column result smallint check (result between -1 and 1);
create index games_result on public.games (finished_at, player) where result is not null;

update public.games g set result = t.result from (
  select x.id, case when d.left_by = x.player then -1 when d.left_by is not null then 1 else sign(x.total - max(y.total)) end as result
  from public.games x join public.duels d on d.code = x.duel join public.games y on y.duel = x.duel and y.player <> x.player and y.total is not null
  where x.total is not null group by x.id, d.left_by) t
where g.id = t.id;

-- Hesap silinirken bu sütunlara bakılır
create index duels_a on public.duels (a);
create index duels_b on public.duels (b);
create index duels_left on public.duels (left_by);

/* Yalnızca sunucu işlevi: biten düellonun iki puanını ve sonucunu birden yazar; biri sayfayı kapatsa da ötekinin sonucu tamdır */
create or replace function public.record_duel(p_game uuid, p_player uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.duels;
begin
  -- İki oyuncunun isteği aynı anda gelir
  select x.* into d from public.duels x join public.games y on y.duel = x.code where y.id = p_game and y.player = p_player for update of x;
  with r as (select * from jsonb_to_recordset(p_rows) x (player uuid, total integer, goals integer))
  update public.games g set finished_at = now(), total = r.total, goals = r.goals, shots = 5,
      -- Rakibi hesabını silip giden kazanmış sayılır
      result = case when d.left_by = r.player then -1 when d.left_by is not null then 1 else coalesce(sign(r.total - (select y.total from r y where y.player <> r.player)), 1) end
    from r where g.duel = d.code and g.player = r.player and g.finished_at is null;
  -- İki telefon da aynı sonucu göstersin diye rakibin puanı da buradan gider
  return (select jsonb_build_object('total', g.total, 'duel', d.code, 'foe', (
      select x.total from public.games x where x.duel = d.code and x.player <> p_player and x.player in (d.a, d.b)))
    from public.games g where g.id = p_game);
end $$;

/* Düello tablosu. p_period: hafta | tum. Çok kazanan öndedir; eşitlikte az kaybeden, sonra çok oynayan. */
create function public.duelists(p_period text default 'tum') returns jsonb language sql stable security definer set search_path = '' as $$
  with tally as (
    select g.player, p.name, count(*) as played, count(*) filter (where g.result = 1) as won, count(*) filter (where g.result = -1) as lost, max(g.finished_at) as at
    from public.games g join public.players p on p.id = g.player and not p.guest
    where g.result is not null and (p_period = 'tum' or g.finished_at >= private.week_start())
    group by g.player, p.name
  ), ranked as (
    select *, rank() over (order by won desc, lost, played desc) as rank, row_number() over (order by won desc, lost, played desc, at) as n from tally
  )
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'played', played, 'won', won, 'lost', lost, 'me', player is not distinct from auth.uid()) order by n)
      from ranked where n <= 50 or player = auth.uid()), '[]'))
$$;

-- Lider tablosu ------------------------------------------------------------------------------------

/* Oyuncuların bir modda, iki an arasındaki en iyi puanları; günün maçında günün kendisi verilir. Adını yazmayanın adı boş gelir. */
create function private.bests(p_mode text, p_from timestamptz, p_to timestamptz, p_day date) returns table (player uuid, name text, total integer, goals integer, at timestamptz)
language sql stable set search_path = '' as $$
  select b.player, p.name, b.total, b.goals, b.finished_at from (
    select distinct on (g.player) g.player, g.total, g.goals, g.finished_at from public.games g
    where g.mode = p_mode and p_mode <> 'duello' and g.total > 0
      and case when p_mode = 'gunluk' then g.day = p_day else g.finished_at >= p_from and g.finished_at < p_to end
    order by g.player, g.total desc, g.finished_at) b left join public.players p on p.id = b.player
$$;

/* p_period: hafta | tum. Günün maçı hep bugünü gösterir. Adını yazmayan listede görünmez, unnamed onların sayısıdır.
   last: tablo sıfırlanmadan önceki dönemin birincisi; yeni başlayan boş tablo silinmiş sanılmasın */
create or replace function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb language sql stable security definer set search_path = '' as $$
  with b as materialized (select * from private.bests(p_mode, case when p_period = 'tum' then '-infinity' else private.week_start() end, 'infinity', private.today())),
  ranked as (select *, rank() over (order by total desc) as rank, row_number() over (order by total desc, at) as n from b where name is not null)
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'unnamed', (select count(*) from b where name is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'total', total, 'goals', goals, 'me', player is not distinct from auth.uid()) order by n)
      from ranked where n <= 50 or player = auth.uid()), '[]'),
    'last', case when p_mode = 'gunluk' or p_period <> 'tum' then (select jsonb_build_object('name', name, 'total', total)
      from private.bests(p_mode, private.week_start() - interval '7 days', private.week_start(), private.today() - 1) where name is not null order by total desc, at limit 1) end)
$$;

-- Oyuncular ----------------------------------------------------------------------------------------

/* Misafir isteği göremez, düelloya çağrılamaz; üye olması gerektiği satırında yazar */
create or replace function private.card(u uuid, p public.players) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('tag', p.tag, 'name', p.name, 'on', private.is_on(p.id), 'me', p.id is not distinct from u, 'bond', private.bond(u, p.id), 'guest', not private.is_member(p.id),
    'best', (select max(g.total) from public.games g where g.player = p.id and g.mode = 'sonsuz'))
$$;

create index players_fold on public.players (private.fold(name)) where not guest;

/* Bir kişinin üye olmadan önceki ya da başka telefondaki misafir hesabı, listede aynı adla ikinci kez çıkmasın:
   aynı addaki üyenin, üye yoksa en son görülen misafirin satırı kalır. Arkadaşı ve kendisi hep görünür. */
create function private.listed(u uuid, p public.players) returns boolean language sql stable set search_path = '' as $$
  select not p.guest and (p.id is not distinct from u or private.is_member(p.id) or private.bond(u, p.id) is not null
    or not exists (select from public.players q where not q.guest and private.fold(q.name) = private.fold(p.name) and q.id <> p.id
      and (private.is_member(q.id) or (q.seen_at, q.id) > (p.seen_at, p.id))))
$$;

/* Adını yazmış bütün oyuncular. p_skip: çevrim dışı olanlardan kaçı atlanacak; çevrim içi olanlar yalnızca ilk sayfada gelir. */
create or replace function public.players(p_skip integer default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  with l as materialized (select p.id, p.name, p.seen_at, private.is_on(p.id) as here from public.players p where private.listed(auth.uid(), p)),
  near as (select l.*, row_number() over (order by l.id = auth.uid() desc nulls last, private.bond(auth.uid(), l.id) = 'arkadas' desc nulls last, private.fold(l.name)) as n from l where l.here and p_skip = 0),
  far as (select l.* from l where not l.here order by l.seen_at desc, l.id offset greatest(p_skip, 0) limit 50)
  select jsonb_build_object(
    'online', private.online_count(),
    'named', (select count(*) from l where here),
    'total', (select count(*) from l),
    'near', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.n) from near x join public.players p on p.id = x.id where x.n <= 100), '[]'),
    'far', coalesce((select jsonb_agg(private.card(auth.uid(), p) order by x.seen_at desc, x.id) from far x join public.players p on p.id = x.id), '[]'))
$$;

create or replace function public.find_players(p_text text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.need_user(); q text := private.fold(btrim(coalesce(p_text, '')));
begin
  if char_length(q) < 2 then return '[]'; end if;
  return (select coalesce(jsonb_agg(c), '[]') from (
    select private.card(u, p) as c from public.players p where p.id <> u and position(q in private.fold(p.name)) > 0 and private.listed(u, p)
    order by private.fold(p.name) = q desc, position(q in private.fold(p.name)), private.is_on(p.id) desc, p.name limit 20) t);
end $$;

/* Çağrı yalnızca üyeye ulaşır */
create or replace function public.call_friend(p_code text, p_tag uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  if private.bond(u, x) is distinct from 'arkadas' or not private.is_member(x) then raise exception 'oyuncu_yok'; end if;
  if not exists (select from public.duels where code = p_code and owner = u and starts_at is null) then raise exception 'duello_yok'; end if;
  insert into private.invites (code, player) values (p_code, x) on conflict (code, player) do update set declined = false, at = now();
end $$;

/* Açık sayfa 10 saniyede bir haber verir; üye, bekleyen istek sayısını ve düello çağrısını da alır.
   name ve member: sunucunun tanıdığı oyuncu; telefon kendini başka sanıyorsa düzeltir. fans: misafire istek göndermiş üyeler */
create or replace function public.hello(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid()); m boolean := private.is_member(auth.uid());
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id, player) values (p_id, u) on conflict (id) do update set seen_at = now(), player = excluded.player;
  end if;
  delete from private.online where seen_at < now() - interval '3 minutes';
  update public.players set seen_at = now() where id = u and seen_at < now() - interval '1 minute';
  return jsonb_build_object(
    'online', private.online_count(),
    'member', m,
    'name', (select name from public.players where id = u and not guest),
    'requests', (select count(*) from private.friends where m and b = u and state = 'istek'),
    'fans', (select coalesce(jsonb_agg(t.name), '[]') from (select p.name from private.friends f join public.players p on p.id = f.a and not p.guest
      where not m and f.b = u and f.state = 'istek' order by f.at desc limit 3) t),
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where m and i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;

revoke execute on function private.bests(text, timestamptz, timestamptz, date), private.listed(uuid, public.players), public.duelists(text) from public, anon, authenticated;
grant execute on function public.duelists(text) to anon, authenticated;
