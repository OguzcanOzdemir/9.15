/*
 * Lider tablosu yenilenirken haftanın bütün oyunları belleğe alınıyordu; oyunların çoğu adsız oyuncuların, bellek de dar.
 * Artık yalnızca adı olanların oyunları alınır, adsız oyuncular sayılır.
 */
create or replace function private.board(p_mode text, p_start date, p_age interval) returns private.boards
language plpgsql volatile set search_path = '' as $$
declare
  b private.boards;
  since timestamptz := p_start::timestamp at time zone 'Europe/Istanbul';
begin
  select * into b from private.boards where mode = p_mode and start = p_start;
  if not private.turn(p_mode || p_start, b.at, p_age) then return b; end if;

  with s as materialized (
    select p.id as player, p.name, g.total, g.finished_at as at from public.players p join public.games g on g.player = p.id
    where p.name is not null and g.mode = p_mode and g.total > 0 and case when p_mode = 'gunluk' then g.day = p_start else g.finished_at >= since end
  ),
  top as (
    select t.*, (select g.goals from public.games g where g.player = t.player and g.mode = p_mode and g.total = t.total and g.finished_at = t.at limit 1) as goals
    from (select *, rank() over (order by total desc) as rank from s order by total desc, at limit 100) t
  ),
  n as (select count(distinct player) as named from s),
  -- Adı olan olmayan bütün oyuncular
  a as (select count(*) as everyone from (
    select from public.games g where g.player is not null and g.mode = p_mode and g.total > 0
      and case when p_mode = 'gunluk' then g.day = p_start else g.finished_at >= since end group by g.player) x)
  select p_mode, p_start, clock_timestamp(), jsonb_build_object(
    'players', n.named,
    'unnamed', a.everyone - n.named,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('player', player, 'rank', rank, 'name', name, 'total', total, 'goals', goals, 'at', at) order by total desc, at) from top), '[]'),
    -- Geçen haftanın ya da dünün birincisi; her oyuncunun en iyisine dizinden bakılır
    'last', case when p_mode = 'gunluk' or isfinite(p_start) then (
      select jsonb_build_object('name', p.name, 'total', x.total) from public.players p cross join lateral (
        select g.total, g.finished_at from public.games g where g.player = p.id and g.mode = p_mode and g.total > 0
          and case when p_mode = 'gunluk' then g.day = p_start - 1 else g.finished_at >= since - interval '7 days' and g.finished_at < since end
        order by g.total desc, g.finished_at limit 1) x
      where p.name is not null order by x.total desc, x.finished_at limit 1) end),
    coalesce((select array_agg(total order by total) from s), '{}')
    into b from n, a;
  insert into private.boards values (b.*) on conflict (mode, start) do update set at = excluded.at, data = excluded.data, totals = excluded.totals;
  return b;
end $$;
