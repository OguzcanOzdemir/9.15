-- Ad süzgeci: eklerle ve rakamlarla yazılan küfürleri de yakalar; eskiden girmiş olanlar numaralı ada döner

-- Oyuncu kaydına yazan istekler sıraya girmesin: kilit hemen alınamazsa kurulum vazgeçer
set local lock_timeout = '2s';

/* private.bad_words düz sözlerdir; buradaki kalıp ekleri ve birleşik yazılanları yakalar, "eksik", "klasik", "seksen", "zincir" geçer */
create or replace function private.name_ok(n text) returns boolean language plpgsql stable set search_path = '' as $$
declare
  plain text := private.fold(n);
  flat text := translate(plain, '013457', 'oieast');
  bad constant text := '(?<!ek|kla)sik(en|er|ici|ecem|ecek|em|eyi|iyor|im|ti[mnr]|ardi)|sken\M|skci|\ms2ci|sokim|sokucu|soksok|unaq\M'
    || '|domal[td]|amcuk|anani[sz]|\manneni(\M|s)|got(sik|elek|lek|ver)|yarra|saksoc|girici|osuruk|\mbok(cu|gibi)|bokkok|bacipatla|kadindov'
    || '|seks(?!en)|\msex|sex\M|porn|klitoris|masturb|dildo|penis|vajin|tecavuz|kaltak|kerhane|surtuk|yavsak|\mpust\M|serefsiz|gerizekali|kancik'
    || '|zenci(?!r)|sunnetsiz|\madolf(?!o)|netanyahu|\mfeto|\mpkk\M|\mallah(\M|c)|faggot|\m(cunt|dick|cock|rape|slut|puss[iy])\M';
begin
  return regexp_replace(plain, '[^a-z]+', ' ', 'g') !~ bad and regexp_replace(flat, '[^a-z2]+', ' ', 'g') !~ bad and not exists (
    select from private.bad_words b
    where case when b.whole then b.word = any (regexp_split_to_array(flat, '[^a-z]+')) or b.word = regexp_replace(flat, '[^a-z]', '', 'g')
          else position(b.word in regexp_replace(flat, '[^a-z]', '', 'g')) > 0 end);
end $$;

select private.hide_name(id) from public.players where not guest and not private.name_ok(name);
