-- Liderler penceresindeki sayı: bütün modlarda oynanıp bitirilmiş oyunlar. Düelloyu iki kişi oynar, bir oyun sayılır.
create function public.games_played() returns integer language sql stable security definer set search_path = '' as $$
  select (count(*) filter (where duel is null) + count(distinct duel))::integer from public.games where finished_at is not null
$$;
revoke execute on function public.games_played() from public, anon, authenticated;
grant execute on function public.games_played() to anon, authenticated;
