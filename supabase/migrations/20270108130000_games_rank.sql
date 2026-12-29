-- Her puanda haftanın bütün oyunları taranıyordu; oysa sırada yalnızca adı olan oyuncular sayılır.
-- Dizin adlı oyuncuların oyunlarına doğrudan gider, sonuç aynıdır. Tablo meşgulse beklemeden vazgeçer.
set local lock_timeout = '2s';
create index games_rank on public.games (player, mode, total) include (finished_at, day) where total > 0;
