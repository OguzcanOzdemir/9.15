-- Bütün oyuncuların listesi: önce çevrim içi olanlar, sonra en son oynayandan başlayarak ötekiler.

-- Yalnızca sıralama içindir, kimseye gösterilmez
alter table public.players add column seen_at timestamptz not null default now();
update public.players p set seen_at = coalesce((select max(g.created_at) from public.games g where g.player = p.id), p.created_at);
create index players_seen on public.players (seen_at desc, id) where not guest;

/* Çevrim içi kişi sayısı; iki sekme açan oyuncu bir kez sayılır */
create function private.online_count() returns bigint language sql stable set search_path = '' as
$$ select greatest(1, count(distinct coalesce(player, id))) from private.online where seen_at > now() - interval '50 seconds' $$;

/* Açık sayfa 10 saniyede bir haber verir; bekleyen istek sayısını ve düello çağrısını alır */
create or replace function public.hello(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid());
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id, player) values (p_id, u) on conflict (id) do update set seen_at = now(), player = excluded.player;
  end if;
  delete from private.online where seen_at < now() - interval '3 minutes';
  update public.players set seen_at = now() where id = u and seen_at < now() - interval '1 minute';
  return jsonb_build_object(
    'online', private.online_count(),
    'requests', (select count(*) from private.friends where b = u and state = 'istek'),
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;

/* Adını yazmış bütün oyuncular. p_skip: çevrim dışı olanlardan kaçı atlanacak; çevrim içi olanlar yalnızca ilk sayfada gelir. */
create function public.players(p_skip integer default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  with o as (select distinct player from private.online where player is not null and seen_at > now() - interval '50 seconds'),
  near as (select p.* from public.players p join o on o.player = p.id where not p.guest and p_skip = 0
    order by p.id = auth.uid() desc nulls last, private.bond(auth.uid(), p.id) = 'arkadas' desc nulls last, private.fold(p.name) limit 100),
  far as (select p.* from public.players p where not p.guest and p.id not in (select player from o) order by p.seen_at desc, p.id offset greatest(p_skip, 0) limit 50)
  select jsonb_build_object(
    'online', private.online_count(),
    'named', (select count(*) from public.players p join o on o.player = p.id where not p.guest),
    'total', (select count(*) from public.players where not guest),
    'near', coalesce((select jsonb_agg(private.card(auth.uid(), n::public.players) order by n.id = auth.uid() desc nulls last, private.bond(auth.uid(), n.id) = 'arkadas' desc nulls last, private.fold(n.name)) from near n), '[]'),
    'far', coalesce((select jsonb_agg(private.card(auth.uid(), f::public.players) order by f.seen_at desc, f.id) from far f), '[]'))
$$;

revoke execute on function private.online_count(), public.players(integer) from public, anon, authenticated;
grant execute on function public.players(integer) to anon, authenticated;
