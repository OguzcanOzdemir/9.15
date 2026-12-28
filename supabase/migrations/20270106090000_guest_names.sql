/* Adı yalnızca üyeler verebilir */
create or replace function public.set_name(p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.need_user();
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  perform private.need_member(u);
  if n !~ '^[A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ ._-]{2,16}$' or n !~ '[A-Za-z0-9çğıöşüÇĞİÖŞÜ]' then raise exception 'ad_gecersiz'; end if;
  if not private.name_ok(n) then raise exception 'ad_uygunsuz'; end if;
  insert into public.players (id, name) values (u, n) on conflict (id) do update set name = excluded.name, guest = false;
  return n;
end $$;

/* Misafirlerin önceden verdiği adlar numaraya döner. Puanları tabloda kalır, üye olunca adlarını yazarlar. */
with g as (select p.id, row_number() over () as n from public.players p where not p.guest and not private.is_member(p.id)),
numbers as (select x, row_number() over () as n from (select x from generate_series(10000, 99999) x order by random()) r)
update public.players p set name = 'Misafir ' || numbers.x, guest = true from g join numbers using (n) where p.id = g.id;

/* Sıra, tabloda görünen herkesle birlikte sayılır: numaralı misafirler de tablodadır */
create or replace function public.record_game(p_game uuid, p_player uuid, p_total integer, p_goals integer, p_shots integer) returns jsonb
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
