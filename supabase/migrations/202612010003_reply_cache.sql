-- AI answers saved per chatbot so a repeated question is answered from the database instead of the webhook.

begin;

alter table public.support_bots add column cache_replies boolean not null default true;

create table public.support_reply_cache (
    id uuid primary key default gen_random_uuid(),
    bot_id uuid not null references public.support_bots(id) on delete cascade,
    question_key text not null,
    question text not null,
    answer text not null,
    hits integer not null default 0,
    created_at timestamptz not null default now(),
    unique (bot_id, question_key)
);

create index support_reply_cache_recent on public.support_reply_cache (bot_id, created_at desc);
alter table public.support_reply_cache enable row level security;
revoke all on public.support_reply_cache from public, anon, authenticated;
grant select, insert, update, delete on public.support_reply_cache to chatbot_api;
create policy chatbot_api_reply_cache on public.support_reply_cache to chatbot_api using (true) with check (true);

commit;
