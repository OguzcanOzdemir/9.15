-- Seviye ve seçimler hesapla birlikte her telefona gelir. Oyun bunu yalnızca giriş yapmış oyuncu için çağırır.
-- XP puan değildir, sıralamaya girmez; bu yüzden oyunun bildirdiği değer yazılır.

/* Her telefonun kazandığı ayrı satırda durur. Toplam onların toplamıdır: iki telefon birbirini silmez, yinelenen istek iki kez sayılmaz. */
create table private.earned (
  player uuid not null references auth.users (id) on delete cascade,
  device uuid not null,
  xp integer not null check (xp between 0 and 10000000),
  games integer not null check (games between 0 and 10000000),
  primary key (player, device)
);
/* Toplanmayan her şey: forma, saç, rekorlar, görevler. rev: araya başka telefon girdiyse eskisi üstüne yazmasın diye */
create table private.progress (
  player uuid primary key references auth.users (id) on delete cascade,
  rev integer not null default 0,
  state jsonb,
  updated_at timestamptz not null default now()
);
alter table private.earned enable row level security;
alter table private.progress enable row level security;
revoke all on private.earned, private.progress from public, anon, authenticated;

/* p_rev güncel değilse kayıt yazılmaz (saved: false); oyun gelen kaydı kendisininkiyle birleştirip yeniden gönderir.
   p_owner: oturum o arada değiştiyse bir hesabın kaydı ötekine yazılmasın diye */
create function public.sync_progress(p_owner uuid, p_device uuid, p_xp integer, p_games integer, p_rev integer, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.need_user(); r private.progress; mine private.earned; ok boolean;
begin
  if p_owner is distinct from u then raise exception 'baska_hesap'; end if;
  if p_device is null or p_rev is null or coalesce(p_xp, -1) not between 0 and 10000000 or coalesce(p_games, -1) not between 0 and 10000000
    or jsonb_typeof(p_state) is distinct from 'object' or length(p_state::text) > 4000 then raise exception 'kayit_gecersiz'; end if;
  insert into private.progress (player) values (u) on conflict (player) do nothing;
  select * into r from private.progress where player = u for update;
  if not exists (select from private.earned where player = u and device = p_device)
    and (select count(*) from private.earned where player = u) >= 200 then raise exception 'cok_hizli'; end if;
  insert into private.earned as e (player, device, xp, games) values (u, p_device, p_xp, p_games)
    on conflict (player, device) do update set xp = greatest(e.xp, excluded.xp), games = greatest(e.games, excluded.games)
    returning * into mine;
  ok := r.rev = p_rev;
  if ok and r.state is distinct from p_state then
    update private.progress set state = p_state, rev = rev + 1, updated_at = now() where player = u returning * into r;
  end if;
  return (select jsonb_build_object('saved', ok, 'rev', r.rev, 'state', r.state, 'xp', sum(xp), 'games', sum(games), 'mine', jsonb_build_object('xp', mine.xp, 'games', mine.games))
    from private.earned where player = u);
end $$;

revoke execute on function public.sync_progress(uuid, uuid, integer, integer, integer, jsonb) from public, anon, authenticated;
grant execute on function public.sync_progress(uuid, uuid, integer, integer, integer, jsonb) to authenticated;
