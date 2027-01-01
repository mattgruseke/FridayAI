-- Watch, Read and Listen. Run after schema.sql and households.sql. Safe to re-run.
--
-- The Entertainment list also takes YouTube videos, articles and podcast episodes, and
-- remembers the link to open them. Nothing already on the list changes, and who can see
-- it stays as it was.

alter table public.watchlist add column if not exists url text;

-- Only web addresses, since this ends up as something people tap.
alter table public.watchlist drop constraint if exists watchlist_url_check;
alter table public.watchlist add constraint watchlist_url_check
  check (char_length(url) <= 2000 and url ~* '^https?://');

alter table public.watchlist drop constraint if exists watchlist_media_kind_check;
alter table public.watchlist add constraint watchlist_media_kind_check
  check (media_kind in ('movie', 'tv', 'video', 'book', 'article', 'podcast', 'episode'));
