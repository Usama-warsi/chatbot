-- Visitor history: every page a visitor opens, logged when the page changes (not on every chat poll).

begin;

create table public.support_page_views (
    id bigint generated always as identity primary key,
    visitor_key text not null references public.support_visitors(visitor_key) on delete cascade,
    bot_id uuid not null references public.support_bots(id) on delete cascade,
    url text not null,
    title text not null default '',
    at timestamptz not null default now()
);

create index support_page_views_visitor on public.support_page_views (visitor_key, at);
create index support_page_views_bot on public.support_page_views (bot_id, at desc);
alter table public.support_page_views enable row level security;
revoke all on public.support_page_views from public, anon, authenticated;
grant select, insert, delete on public.support_page_views to chatbot_api;
create policy chatbot_api_page_views on public.support_page_views to chatbot_api using (true) with check (true);

create or replace function public.support_visitor_seen(bot_id uuid, visitor_key text, info jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
    previous timestamptz;
    previous_url text;
    arrived boolean;
    page text := nullif(info->>'url', '');
begin
    select v.last_seen, v.info->>'url' into previous, previous_url from public.support_visitors v
    where v.visitor_key = support_visitor_seen.visitor_key for update;
    if not found then
        insert into public.support_visitors (visitor_key, bot_id, info)
        values (support_visitor_seen.visitor_key, support_visitor_seen.bot_id, support_visitor_seen.info)
        on conflict on constraint support_visitors_pkey do nothing;
        arrived := true;
    else
        arrived := previous < now() - interval '30 minutes';
        update public.support_visitors v set info = v.info || support_visitor_seen.info, last_seen = now(),
            visits = v.visits + case when arrived then 1 else 0 end
        where v.visitor_key = support_visitor_seen.visitor_key;
    end if;
    if page is not null and (arrived or page is distinct from previous_url) then
        insert into public.support_page_views (visitor_key, bot_id, url, title)
        values (support_visitor_seen.visitor_key, support_visitor_seen.bot_id, page, coalesce(info->>'title', ''));
    end if;
    return jsonb_build_object('arrived', arrived);
end;
$$;

commit;
