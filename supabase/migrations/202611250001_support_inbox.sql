begin;

create table public.support_conversations (
    id uuid primary key default gen_random_uuid(),
    visitor_key text not null unique,
    site text not null,
    mode text not null default 'ai' check (mode in ('ai', 'human')),
    revision bigint not null default 0,
    updated_at timestamptz not null default now(),
    preview text not null default '',
    ai_request uuid,
    ai_until timestamptz,
    agent_email text
);

create table public.support_messages (
    conversation_id uuid not null references public.support_conversations(id) on delete cascade,
    sequence bigint not null,
    id uuid not null,
    role text not null check (role in ('visitor', 'ai', 'agent', 'system')),
    text text not null,
    at timestamptz not null default now(),
    primary key (conversation_id, sequence),
    unique (conversation_id, id)
);

create index support_recent on public.support_conversations (updated_at desc, id);
alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_conversations, public.support_messages from anon, authenticated;
grant select, insert, update on public.support_conversations, public.support_messages to service_role;

-- Every transcript mutation and AI ownership check holds the same conversation row lock.
create function public.support_chat(
    action text,
    visitor_key text default null,
    conversation_id uuid default null,
    message_id uuid default null,
    content text default null,
    site_name text default null,
    staff_email text default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
    chat public.support_conversations%rowtype;
    author_role text;
    dispatch boolean := false;
    result jsonb;
begin
    if action = 'visitor' then
        insert into public.support_conversations (visitor_key, site)
        values (support_chat.visitor_key, site_name)
        on conflict on constraint support_conversations_visitor_key_key do nothing;
    end if;

    if action in ('visitor', 'read_visitor') then
        select * into chat from public.support_conversations c
        where c.visitor_key = support_chat.visitor_key for update;
    else
        select * into chat from public.support_conversations c
        where c.id = support_chat.conversation_id for update;
    end if;

    if not found then
        if action = 'read_visitor' then
            return '{"mode":"ai","revision":0,"messages":[]}'::jsonb;
        end if;
        return '{"error":"not_found"}'::jsonb;
    end if;

    if action = 'visitor' then
        if exists (select 1 from public.support_messages m where m.conversation_id = chat.id and m.id = message_id) then
            null;
        elsif chat.mode = 'ai' and chat.ai_until > now() then
            return '{"error":"ai_busy"}'::jsonb;
        else
            author_role := 'visitor';
            if chat.mode = 'ai' then
                chat.ai_request := message_id;
                chat.ai_until := now() + interval '125 seconds';
                dispatch := true;
            end if;
        end if;
    elsif action = 'join' and chat.mode = 'ai' then
        chat.mode := 'human';
        chat.ai_request := null;
        chat.ai_until := null;
        chat.agent_email := staff_email;
        author_role := 'system';
        content := 'A support agent joined the chat.';
    elsif action = 'release' and chat.mode = 'human' then
        chat.mode := 'ai';
        chat.agent_email := null;
        author_role := 'system';
        content := 'The AI assistant is available again.';
    elsif action = 'reply' then
        if chat.mode <> 'human' then
            return '{"error":"join_first"}'::jsonb;
        end if;
        if not exists (select 1 from public.support_messages m where m.conversation_id = chat.id and m.id = message_id) then
            author_role := 'agent';
        end if;
    elsif action = 'ai_check' then
        return jsonb_build_object('allowed', coalesce(chat.mode = 'ai' and chat.ai_request = message_id and chat.ai_until > now(), false));
    elsif action in ('ai_reply', 'ai_error') then
        if chat.mode <> 'ai' or chat.ai_request is distinct from message_id or chat.ai_until <= now() then
            return '{"discarded":true}'::jsonb;
        end if;
        chat.ai_request := null;
        chat.ai_until := null;
        author_role := case when action = 'ai_reply' then 'ai' else 'system' end;
        message_id := null;
    end if;

    if author_role is not null then
        update public.support_conversations c set
            mode = chat.mode, revision = chat.revision + 1, updated_at = now(),
            preview = left(content, 160), ai_request = chat.ai_request,
            ai_until = chat.ai_until, agent_email = chat.agent_email
        where c.id = chat.id returning * into chat;

        insert into public.support_messages (conversation_id, sequence, id, role, text)
        values (chat.id, chat.revision, coalesce(message_id, gen_random_uuid()), author_role, content);
    end if;

    if action in ('ai_reply', 'ai_error') then
        return '{"saved":true}'::jsonb;
    end if;

    select jsonb_build_object(
        'mode', chat.mode,
        'revision', chat.revision,
        'pending', coalesce(chat.ai_until > now(), false),
        'messages', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'text', m.text, 'at', m.at)
            order by m.sequence) filter (where m.id is not null), '[]'::jsonb)
    ) into result from public.support_messages m where m.conversation_id = chat.id;

    if action not in ('visitor', 'read_visitor') then
        result := result || jsonb_build_object('id', chat.id, 'site', chat.site, 'agentEmail', chat.agent_email);
    end if;
    if dispatch then
        result := result || jsonb_build_object('dispatchId', chat.id, 'dispatchSite', chat.site);
    end if;
    return result;
end;
$$;

revoke all on function public.support_chat(text, text, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.support_chat(text, text, uuid, uuid, text, text, text) to service_role;

commit;
