-- Düello ve arkadaşlık üyelik ister. Misafir tek başına oynar, tabloya girer, oyuncu listesine bakar.
-- Misafirin eski düelloları ve arkadaşları durur, giriş yapınca hesabına geçer.

create function private.is_member(u uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select from auth.users where id = u and not is_anonymous) $$;

create function private.need_member(u uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not private.is_member(u) then raise exception 'uyelik_gerek'; end if;
end $$;

/* Rakip arayan, düello açan ve düelloya katılan buradan geçer: üye olmalıdır, adı yoksa geçici ad alır */
create or replace function private.need_name(u uuid) returns void language plpgsql volatile set search_path = '' as $$
begin
  perform private.need_member(u);
  insert into public.players (id, name, guest) values (u, 'Misafir ' || (1000 + floor(random() * 9000))::integer, true) on conflict (id) do nothing;
end $$;

/* İstek gönderen, yanıtlayan, arkadaşlıktan çıkaran ve düelloya çağıran buradan geçer */
create or replace function private.by_tag(u uuid, p_tag uuid) returns uuid language plpgsql stable set search_path = '' as $$
declare x uuid;
begin
  perform private.need_member(u);
  select id into x from public.players where tag = p_tag and not guest and id <> u;
  if x is null then raise exception 'oyuncu_yok'; end if;
  return x;
end $$;

/* Rövanş: ilk isteyen yeni düelloyu açar, öteki aynı odaya girer */
create or replace function public.rematch(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); d public.duels;
begin
  perform private.need_member(u);
  select * into d from public.duels where code = lower(p_code) for update;
  if not found or not exists (select from public.games where duel = d.code and player = u) then raise exception 'duello_yok'; end if;
  if d.next is null then
    d.next := private.open_duel(u);
    update public.duels set next = d.next where code = d.code;
  end if;
  perform private.seat(d.next, u);
  return d.next;
end $$;

create or replace function public.my_friends() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(c order by array_position(array['gelen', 'arkadas', 'giden'], c ->> 'bond'), c -> 'on' desc, private.fold(c ->> 'name')), '[]')
  from (select private.card(auth.uid(), p) as c from private.friends f join public.players p on p.id = case when f.a = auth.uid() then f.b else f.a end
    where private.is_member(auth.uid()) and (f.a = auth.uid() or f.b = auth.uid()) and not (f.b = auth.uid() and f.state = 'ret')) t
$$;

/* Açık sayfa 10 saniyede bir haber verir; üye, bekleyen istek sayısını ve düello çağrısını da alır */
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
    'requests', (select count(*) from private.friends where m and b = u and state = 'istek'),
    -- Çağıran hâlâ bekliyorsa
    'invite', (select jsonb_build_object('code', d.code, 'name', p.name) from private.invites i
      join public.duels d on d.code = i.code and d.starts_at is null
      join public.games g on g.duel = d.code and g.player = d.owner and g.started_at is null and g.seen_at > now() - interval '8 seconds'
      join public.players p on p.id = d.owner
      where m and i.player = u and not i.declined and private.bond(u, d.owner) = 'arkadas' order by i.at desc limit 1));
end $$;

revoke execute on function private.is_member(uuid), private.need_member(uuid) from public, anon, authenticated;
