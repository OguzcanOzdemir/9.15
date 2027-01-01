/* Uygunsuz ad tabloda **** görünür; oyuncu başka bir ad yazabilir */
create or replace function private.hide_name(p uuid) returns void language sql set search_path = '' as $$
  update private.reports r set closed = true, hidden = true from public.players x
    where r.player = p and r.why = 'ad' and x.id = p and not x.guest and r.name = x.name;
  update public.players set name = '****', guest = true where id = p and not guest;
$$;
