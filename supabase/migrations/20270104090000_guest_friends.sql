-- Arkadaşlık yalnızca üyeler arasında kurulur: misafir istek gönderemez (need_member), ona da istek gönderilemez.
-- Önceden kurulmuş arkadaşlıklar durur.

/* İstek gönderir; öteki daha önce istemişse arkadaş olurlar. Yeni durumu döndürür. */
create or replace function public.ask_friend(p_tag uuid) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); x uuid := private.by_tag(u, p_tag);
begin
  if not private.is_member(x) then raise exception 'oyuncu_yok'; end if;
  if not exists (select from public.players where id = u and not guest) then raise exception 'ad_gerek'; end if;
  update private.friends set state = 'arkadas', at = now() where a = x and b = u and state <> 'arkadas';
  if not found then
    if (select count(*) from private.friends where a = u and state <> 'arkadas') >= 50 or (select count(*) from private.friends where u in (a, b)) >= 300 then raise exception 'cok_istek'; end if;
    insert into private.friends (a, b) values (u, x) on conflict do nothing;
    update private.friends set state = 'istek', at = now() where a = u and b = x and state = 'ret' and at < now() - interval '7 days';
  end if;
  return private.bond(u, x);
end $$;

/* Açık sayfa 10 saniyede bir haber verir; üye, bekleyen istek sayısını ve düello çağrısını da alır.
   name ve member: sunucunun tanıdığı oyuncu; telefon kendini başka sanıyorsa düzeltir */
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
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where m and i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;
