-- Optional JSON API with the website's live data (services, products, prices, posts).
-- It is sent to the n8n workflow as apiUrl so its "Get Site Data" tool can read it.

begin;

alter table public.support_bots add column data_api_url text not null default '';

commit;
