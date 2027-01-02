-- Menüdeki Oyna düğmesi şu an kaç kişinin üç can oynadığını gösterir; düello sayısıyla birlikte dakikada bir sayılır.

/* solo: sayfası oyunda olan ve son başladığı oyun üç can olan oyuncular */
alter table private.crowd add column solo integer not null default 0;

create or replace function private.crowd_now() returns private.crowd language plpgsql volatile set search_path = '' as $$
declare c private.crowd;
begin
  select * into c from private.crowd;
  if private.turn('crowd', c.at, '1 minute') then
    select true, clock_timestamp(), greatest(1, count(distinct coalesce(player, id)) filter (where seen_at > now() - interval '50 seconds')), count(*),
      -- Sıra en çok 45 saniye sürer
      (select 2 * count(*) from public.duels d where d.turn_at > now() - interval '50 seconds' and not private.duel_over(d)),
      (select count(distinct o.player) from private.online o
        cross join lateral (select g.mode from public.games g where g.player = o.player order by g.created_at desc limit 1) son
        where o.play and o.seen_at > now() - interval '50 seconds' and son.mode = 'sonsuz') into c from private.online;
    insert into private.crowd values (c.*) on conflict (one) do update set at = excluded.at, people = excluded.people, pages = excluded.pages, duels = excluded.duels, solo = excluded.solo;
  end if;
  return c;
end $$;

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
    'duels', c.duels,
    'solo', c.solo,
    'member', m,
    'name', (select name from public.players where id = u and not guest),
    'requests', (select count(*) from private.friends where m and b = u and state = 'istek'),
    'near', m and exists (select from private.friends f join private.online o on o.player = case when f.a = u then f.b else f.a end and o.seen_at > now() - interval '50 seconds'
      where f.state = 'arkadas' and (f.a = u or f.b = u)),
    'invite', case when m then private.caller(u) end);
end $$;
