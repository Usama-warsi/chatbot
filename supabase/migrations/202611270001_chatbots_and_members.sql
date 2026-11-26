begin;

create table public.support_bots (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    color text not null default '#155a70',
    greeting text not null default 'Hi! How can I help you today?',
    prompt text not null default '',
    origins text[] not null default '{}',
    webhooks jsonb not null default '[]',
    active_webhook uuid,
    revision bigint not null default 0
);

create table public.support_bot_members (
    bot_id uuid not null references public.support_bots(id),
    email text not null check (email = lower(email)),
    primary key (bot_id, email)
);

create index support_bot_members_email on public.support_bot_members (email);
alter table public.support_conversations add column bot_id uuid references public.support_bots(id);
create index support_bot_recent on public.support_conversations (bot_id, updated_at desc, id);
alter table public.support_bots enable row level security;
alter table public.support_bot_members enable row level security;
revoke all on public.support_bots, public.support_bot_members from public, anon, authenticated;
grant select, insert, update on public.support_bots to chatbot_api;
grant select, insert, delete on public.support_bot_members to chatbot_api;
create policy chatbot_api_bots on public.support_bots to chatbot_api using (true) with check (true);
create policy chatbot_api_members on public.support_bot_members to chatbot_api using (true) with check (true);

create function public.support_bot_visitor(
    bot_id uuid,
    action text,
    visitor_key text,
    message_id uuid default null,
    content text default null,
    site_name text default null,
    use_ai boolean default true
) returns jsonb language plpgsql set search_path = '' as $$
declare
    result jsonb;
begin
    if action = 'visitor' then
        insert into public.support_conversations (visitor_key, site, bot_id)
        values (support_bot_visitor.visitor_key, site_name, support_bot_visitor.bot_id)
        on conflict on constraint support_conversations_visitor_key_key do nothing;
    end if;

    if exists (
        select 1 from public.support_conversations c
        where c.visitor_key = support_bot_visitor.visitor_key
          and c.bot_id is distinct from support_bot_visitor.bot_id
    ) then
        return '{"error":"not_found"}'::jsonb;
    end if;
    if action not in ('visitor', 'read_visitor') then
        return '{"error":"not_found"}'::jsonb;
    end if;
    if action = 'visitor' and not use_ai then
        update public.support_conversations c set ai_request = null, ai_until = null
        where c.visitor_key = support_bot_visitor.visitor_key and c.ai_request is not null;
    end if;
    result := public.support_chat(action, support_bot_visitor.visitor_key, null, message_id, content, site_name);
    if not use_ai then
        if result ? 'dispatchId' then
            update public.support_conversations c set ai_request = null, ai_until = null
            where c.id = (result->>'dispatchId')::uuid;
        end if;
        result := (result - 'dispatchId' - 'dispatchSite') || '{"pending":false}'::jsonb;
    end if;
    return result;
end;
$$;

revoke all on function public.support_bot_visitor(uuid, text, text, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.support_bot_visitor(uuid, text, text, uuid, text, text, boolean) to chatbot_api;

commit;
