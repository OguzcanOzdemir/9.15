-- Uygunsuz ad süzgeci şapkalı harfleri de düz harf sayar (â, î, û adlarda serbest)
create or replace function private.name_ok(n text) returns boolean language plpgsql stable set search_path = '' as $$
declare flat text := translate(private.fold(n), '013457', 'oieast');
begin
  return not exists (
    select from private.bad_words b
    where case when b.whole then b.word = any (regexp_split_to_array(flat, '[^a-z]+')) or b.word = regexp_replace(flat, '[^a-z]', '', 'g')
          else position(b.word in regexp_replace(flat, '[^a-z]', '', 'g')) > 0 end);
end $$;
