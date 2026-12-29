-- Kalabalıkta her sayfanın her nabzı eski kayıtları silmeye kalkışıyor, istekler birbirinin kilidini bekliyordu.
-- Temizlik artık elli istekte bir yapılır ve başkasının tuttuğu satırı beklemez. Gerisi aynıdır.
create or replace function public.hello(p_id uuid, p_play boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (select id from auth.users where id = auth.uid()); m boolean := private.is_member(auth.uid());
begin
  if p_id is not null and (select count(*) from private.online) < 20000 then
    insert into private.online (id, player, play) values (p_id, u, coalesce(p_play, false))
      on conflict (id) do update set seen_at = now(), player = excluded.player, play = excluded.play;
  end if;
  if random() < 0.02 then
    delete from private.online where id in (select id from private.online where seen_at < now() - interval '3 minutes' for update skip locked);
  end if;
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
