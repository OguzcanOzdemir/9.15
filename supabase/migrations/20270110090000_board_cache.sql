/*
 * Lider tablosu ve oyun sonundaki sıra her istekte haftanın bütün oyunlarını tarıyordu; oyun sayısı büyüyünce
 * veritabanı buna yetişemedi. Artık tablo arada bir hesaplanır, herkes hazır olanı okur.
 */

/* start: günün maçında gün, haftalık tabloda haftanın başı, bütün zamanlarda -infinity. totals: adı olanların puanları, küçükten büyüğe */
create unlogged table private.boards (
  mode text not null,
  start date not null,
  at timestamptz not null,
  data jsonb not null,
  totals integer[] not null,
  primary key (mode, start)
);
alter table private.boards enable row level security;
alter table private.boards alter column totals set storage external;

/* Tablonun en çok p_age eskimiş hali. Eskidiyse gelenlerden yalnızca biri yeniler, ötekiler beklemeden eldekini alır. */
create function private.board(p_mode text, p_start date, p_age interval) returns private.boards
language plpgsql volatile set search_path = '' set work_mem = '16MB' as $$
declare
  b private.boards;
  lock_id integer := hashtext(p_mode || p_start);
  since timestamptz := p_start::timestamp at time zone 'Europe/Istanbul';
begin
  select * into b from private.boards where mode = p_mode and start = p_start;
  if b.at > clock_timestamp() - p_age then return b; end if;
  -- Salt okunur istek yenileyemez, elindekini gösterir
  if b.at is not null and current_setting('transaction_read_only')::boolean then return b; end if;
  if b.at is null then perform pg_advisory_xact_lock(915, lock_id);
  elsif not pg_try_advisory_xact_lock(915, lock_id) then return b; end if;
  -- Kilit beklenirken başkası yenilemiş olabilir
  select * into b from private.boards where mode = p_mode and start = p_start;
  if b.at > clock_timestamp() - p_age then return b; end if;

  with s as materialized (select * from private.scores(p_mode, since, 'infinity', p_start)),
  top as (select *, rank() over (order by total desc) as rank from s where name is not null order by total desc, at limit 100)
  select p_mode, p_start, clock_timestamp(), jsonb_build_object(
    'players', (select count(*) from (select distinct player from s where name is not null) x),
    'unnamed', (select count(*) from (select distinct player from s where name is null and player is not null) x),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('player', player, 'rank', rank, 'name', name, 'total', total, 'goals', goals, 'at', at) order by total desc, at) from top), '[]'),
    -- Geçen haftanın ya da dünün birincisi; her oyuncunun en iyisine dizinden bakılır
    'last', case when p_mode = 'gunluk' or isfinite(p_start) then (
      select jsonb_build_object('name', p.name, 'total', x.total) from public.players p cross join lateral (
        select g.total, g.finished_at from public.games g where g.player = p.id and g.mode = p_mode and g.total > 0
          and case when p_mode = 'gunluk' then g.day = p_start - 1 else g.finished_at >= since - interval '7 days' and g.finished_at < since end
        order by g.total desc, g.finished_at limit 1) x
      where p.name is not null order by x.total desc, x.finished_at limit 1) end),
    coalesce((select array_agg(total order by total) from s where name is not null), '{}')
    into b;
  insert into private.boards values (b.*) on conflict (mode, start) do update set at = excluded.at, data = excluded.data, totals = excluded.totals;
  return b;
end $$;
revoke execute on function private.board(text, date, interval) from public, anon, authenticated;

/* Bu puanın önünde kaç puan var, artı bir */
create function private.rank_in(b private.boards, p_total integer) returns integer language sql immutable set search_path = '' as $$
  select cardinality(b.totals) - case when b.totals = '{}' then 0 else width_bucket(p_total, b.totals) end + 1
$$;
revoke execute on function private.rank_in(private.boards, integer) from public, anon, authenticated;

/* İlk 100 oyun gelir; oyuncunun en iyi oyunu orada yoksa o da eklenir. players ve unnamed kişi sayısıdır. */
create or replace function public.leaders(p_mode text, p_period text default 'hafta') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  my_name text;
  my_total integer;
  my_goals integer;
  my_at timestamptz;
  b private.boards;
  first date := case when p_mode = 'gunluk' then private.today() when p_period = 'tum' then '-infinity'
    else (private.week_start() at time zone 'Europe/Istanbul')::date end;
begin
  if p_mode is null or p_mode not in ('sonsuz', 'sure', 'gunluk') then return jsonb_build_object('players', 0, 'unnamed', 0, 'rows', '[]'::jsonb, 'last', null); end if;
  b := private.board(p_mode, first, '15 seconds');
  select name into my_name from public.players where id = u;
  if my_name is not null then
    select total, goals, finished_at into my_total, my_goals, my_at from public.games where player = u and mode = p_mode and total > 0
      and case when p_mode = 'gunluk' then day = first else finished_at >= first::timestamp at time zone 'Europe/Istanbul' end
      order by total desc, finished_at limit 1;
  end if;
  return (b.data - 'rows') || jsonb_build_object('rows', (
    with r as (
      select (x->>'rank')::integer as rank, x->>'name' as name, (x->>'total')::integer as total, (x->>'goals')::integer as goals,
        (x->>'at')::timestamptz as at, (x->>'player')::uuid is not distinct from u as me from jsonb_array_elements(b.data->'rows') x
    ), a as (
      select * from r
      union all
      select private.rank_in(b, my_total), my_name, my_total, my_goals, my_at, true
        where my_total is not null and not exists (select from r where me and total >= my_total)
    )
    select coalesce(jsonb_agg(jsonb_build_object('rank', rank, 'name', case when me then coalesce(my_name, name) else name end,
      'total', total, 'goals', goals, 'me', me) order by total desc, at), '[]') from a));
end $$;

/* Oyun sonundaki sıra, en iyi oyunun tablodaki sırasıdır */
create or replace function public.record_game(p_game uuid, p_player uuid, p_total integer, p_goals integer, p_shots integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; since timestamptz; best integer; first date;
begin
  update public.games set finished_at = now(), total = p_total, goals = p_goals, shots = p_shots
    where id = p_game and player = p_player and started_at is not null and finished_at is null;
  -- Yanıtı kaybolan istek yinelenirse aynı sonucu alır
  select * into g from public.games where id = p_game and player = p_player;
  if g.total is null then raise exception 'oyun_yok'; end if;
  if g.mode = 'duello' then return jsonb_build_object('total', g.total, 'duel', g.duel); end if;
  since := case when g.mode = 'gunluk' then '-infinity' else private.week_start() end;
  first := case when g.mode = 'gunluk' then g.day else (since at time zone 'Europe/Istanbul')::date end;
  select max(total) into best from public.games where player = p_player and mode = g.mode and finished_at >= since and day is not distinct from g.day;
  return jsonb_build_object('total', g.total, 'best', best, 'rank', private.rank_in(private.board(g.mode, first, '1 minute'), best));
end $$;

/* Bütün zamanlarda oynanan oyun sayısı; o da dakikada bir hesaplanır */
create unlogged table private.played (one boolean primary key default true check (one), at timestamptz not null, n integer not null);
alter table private.played enable row level security;
create or replace function public.games_played() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare p private.played;
begin
  select * into p from private.played;
  if p.at > clock_timestamp() - interval '1 minute' then return p.n; end if;
  if p.at is not null and current_setting('transaction_read_only')::boolean then return p.n; end if;
  if p.at is null then perform pg_advisory_xact_lock(915, 0);
  elsif not pg_try_advisory_xact_lock(915, 0) then return p.n; end if;
  select * into p from private.played;
  if p.at > clock_timestamp() - interval '1 minute' then return p.n; end if;
  -- Düellonun iki tarafı bir oyundur
  select true, clock_timestamp(), count(*) filter (where duel is null) + (select count(*) from (select distinct duel from public.games where duel is not null and finished_at is not null) d)
    into p from public.games where finished_at is not null;
  insert into private.played values (p.*) on conflict (one) do update set at = excluded.at, n = excluded.n;
  return p.n;
end $$;

-- İlk gelenler beklemesin
select private.board(m, s, '0') is not null from unnest(array['sonsuz', 'sure']) m,
  unnest(array['-infinity', (private.week_start() at time zone 'Europe/Istanbul')::date]) s;
select private.board('gunluk', private.today(), '0') is not null, public.games_played() is not null;
