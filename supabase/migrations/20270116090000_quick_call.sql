-- Arkadaşın çağrısı birkaç saniyede görünür, rövanşta kimin beklediği bilinir.

/* u'yu çağıran ve hâlâ odasında bekleyen arkadaşı */
create function private.caller(u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
    join public.duels d on d.code = i.code and d.starts_at is null
    join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
    join public.players p on p.id = d.owner
    where i.player = u and i.at > now() - interval '3 minutes' and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1
$$;

/* Çevrim içi arkadaşı olan üye iki hello arasında birkaç saniyede bir sorar */
create function public.my_call() returns jsonb language sql stable security definer set search_path = '' as $$ select private.caller(auth.uid()) $$;

/* near: çevrim içi arkadaşı var, çağrı gelebilir */
create or replace function public.hello(p_id uuid, p_play boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    'near', m and exists (select from private.friends f join private.online o on o.player = case when f.a = u then f.b else f.a end and o.seen_at > now() - interval '50 seconds'
      where f.state = 'arkadas' and (f.a = u or f.b = u)),
    'invite', case when m then private.caller(u) end);
end $$;

/* wants: rakip rövanş odasında bekliyor */
create or replace function public.duel_turn(p_game uuid, p_from int, p_n int default null, p_shot jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    'wants', d.next is not null and exists (select from public.games where duel = d.next and player = foe and seen_at > now() - interval '5 seconds'),
    'left', case d.left_by when u then 'ben' when foe then 'o' end,
    'shots', (select coalesce(jsonb_agg(shot order by n), '[]') from private.kicks where duel = d.code and n >= p_from),
    'rival', (select jsonb_build_object('name', p.name, 'tag', case when not p.guest then p.tag end, 'bond', private.bond(u, p.id), 'away', extract(epoch from now() - seen)) from public.players p where p.id = foe));
end $$;
revoke execute on function private.caller(uuid), public.my_call() from public, anon, authenticated;
grant execute on function public.my_call() to authenticated;
