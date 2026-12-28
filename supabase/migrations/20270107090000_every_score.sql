/* Lider tablosunda her oyun ayrı satırdır: bir kişi birden çok kez yer alabilir */

/* Bir modda, iki an arasında biten bütün puanlı oyunlar; günün maçında günün kendisi verilir. Adı olmayanın adı boş gelir. */
create function private.scores(p_mode text, p_from timestamptz, p_to timestamptz, p_day date) returns table (player uuid, name text, total integer, goals integer, at timestamptz)
language sql stable set search_path = '' as $$
  select g.player, p.name, g.total, g.goals, g.finished_at from public.games g left join public.players p on p.id = g.player
  where g.mode = p_mode and p_mode <> 'duello' and g.total > 0
    and case when p_mode = 'gunluk' then g.day = p_day else g.finished_at >= p_from and g.finished_at < p_to end
$$;
revoke execute on function private.scores(text, timestamptz, timestamptz, date) from public, anon, authenticated;

/* İlk 100 oyun gelir; oyuncunun hiçbir oyunu oraya giremediyse en iyisi de eklenir. players ve unnamed kişi sayısıdır. */
create or replace function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb language sql stable security definer set search_path = '' as $$
  with b as materialized (select * from private.scores(p_mode, case when p_period = 'tum' then '-infinity' else private.week_start() end, 'infinity', private.today())),
  ranked as (select *, rank() over (order by total desc) as rank, row_number() over (order by total desc, at) as n,
    row_number() over (partition by player order by total desc, at) as own from b where name is not null)
  select jsonb_build_object(
    'players', (select count(distinct player) from ranked),
    'unnamed', (select count(distinct player) from b where name is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'total', total, 'goals', goals, 'me', player is not distinct from auth.uid()) order by n)
      from ranked where n <= 100 or (player = auth.uid() and own = 1)), '[]'),
    'last', case when p_mode = 'gunluk' or p_period <> 'tum' then (select jsonb_build_object('name', name, 'total', total)
      from private.scores(p_mode, private.week_start() - interval '7 days', private.week_start(), private.today() - 1) where name is not null order by total desc, at limit 1) end)
$$;
drop function private.bests(text, timestamptz, timestamptz, date);

/* Oyun sonundaki sıra, en iyi oyunun tablodaki sırasıdır: önündeki oyunlar sayılır */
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
  select count(*) into above from public.games x join public.players p on p.id = x.player
    where x.mode = g.mode and x.finished_at >= since and x.day is not distinct from g.day and x.total > best;
  return jsonb_build_object('total', g.total, 'best', best, 'rank', above + 1);
end $$;
