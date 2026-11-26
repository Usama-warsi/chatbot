-- Companies with owner/admin/agent staff, live visitor tracking, and inbox workflow
-- (status, assignment, tags, internal notes, unread state, canned replies, ratings).
-- Existing chatbots and their members move into a "Cynn Studios" company.

begin;

create table public.support_companies (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    status text not null default 'active' check (status in ('active', 'suspended')),
    -- Names the company's Realtime topic. Only signed-in staff receive it.
    realtime_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    created_at timestamptz not null default now()
);

create table public.support_company_members (
    company_id uuid not null references public.support_companies(id) on delete cascade,
    email text not null check (email = lower(email)),
    role text not null check (role in ('owner', 'admin', 'agent')),
    created_at timestamptz not null default now(),
    primary key (company_id, email)
);
create index support_company_members_email on public.support_company_members (email);

alter table public.support_bots add column company_id uuid references public.support_companies(id) on delete cascade;
with company as (insert into public.support_companies (name) values ('Cynn Studios') returning id)
update public.support_bots set company_id = (select id from company);
alter table public.support_bots alter column company_id set not null;
create index support_bots_company on public.support_bots (company_id, name);

insert into public.support_company_members (company_id, email, role)
select distinct b.company_id, m.email, 'agent'
from public.support_bot_members m join public.support_bots b on b.id = m.bot_id
on conflict do nothing;

alter table public.support_bot_members
    drop constraint support_bot_members_bot_id_fkey,
    add constraint support_bot_members_bot_id_fkey foreign key (bot_id) references public.support_bots(id) on delete cascade;
alter table public.support_conversations
    drop constraint support_conversations_bot_id_fkey,
    add constraint support_conversations_bot_id_fkey foreign key (bot_id) references public.support_bots(id) on delete cascade;

alter table public.support_conversations
    add column status text not null default 'open' check (status in ('open', 'closed')),
    add column assignee_email text,
    add column tags text[] not null default '{}',
    add column last_visitor_revision bigint not null default 0,
    add column rating smallint check (rating between 1 and 5),
    add column created_at timestamptz not null default now();
create index support_conversations_status on public.support_conversations (bot_id, status, updated_at desc);

alter table public.support_messages
    drop constraint support_messages_role_check,
    add constraint support_messages_role_check check (role in ('visitor', 'ai', 'agent', 'system', 'note'));

create table public.support_visitors (
    visitor_key text primary key,
    bot_id uuid not null references public.support_bots(id) on delete cascade,
    info jsonb not null default '{}',
    name text not null default '',
    email text not null default '',
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    visits integer not null default 1
);
create index support_visitors_recent on public.support_visitors (bot_id, last_seen desc);

create table public.support_read_state (
    conversation_id uuid not null references public.support_conversations(id) on delete cascade,
    email text not null,
    revision bigint not null,
    primary key (conversation_id, email)
);

create table public.support_canned_replies (
    id uuid primary key default gen_random_uuid(),
    company_id uuid not null references public.support_companies(id) on delete cascade,
    shortcut text not null,
    body text not null,
    unique (company_id, shortcut)
);

alter table public.support_companies enable row level security;
alter table public.support_company_members enable row level security;
alter table public.support_visitors enable row level security;
alter table public.support_read_state enable row level security;
alter table public.support_canned_replies enable row level security;
revoke all on public.support_companies, public.support_company_members, public.support_visitors,
    public.support_read_state, public.support_canned_replies from public, anon, authenticated;
grant select, insert, update, delete on public.support_companies, public.support_company_members,
    public.support_visitors, public.support_read_state, public.support_canned_replies to chatbot_api;
grant delete on public.support_bots, public.support_agent_profiles to chatbot_api;
create policy chatbot_api_companies on public.support_companies to chatbot_api using (true) with check (true);
create policy chatbot_api_company_members on public.support_company_members to chatbot_api using (true) with check (true);
create policy chatbot_api_visitors on public.support_visitors to chatbot_api using (true) with check (true);
create policy chatbot_api_read_state on public.support_read_state to chatbot_api using (true) with check (true);
create policy chatbot_api_canned_replies on public.support_canned_replies to chatbot_api using (true) with check (true);

-- Records a widget heartbeat. "arrived" is true for a first visit or a return after 30 idle minutes.
create function public.support_visitor_seen(bot_id uuid, visitor_key text, info jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
    previous timestamptz;
    arrived boolean;
begin
    select v.last_seen into previous from public.support_visitors v
    where v.visitor_key = support_visitor_seen.visitor_key for update;
    if not found then
        insert into public.support_visitors (visitor_key, bot_id, info)
        values (support_visitor_seen.visitor_key, support_visitor_seen.bot_id, support_visitor_seen.info)
        on conflict on constraint support_visitors_pkey do nothing;
        return '{"arrived":true}'::jsonb;
    end if;
    arrived := previous < now() - interval '30 minutes';
    update public.support_visitors v set info = v.info || support_visitor_seen.info, last_seen = now(),
        visits = v.visits + case when arrived then 1 else 0 end
    where v.visitor_key = support_visitor_seen.visitor_key;
    return jsonb_build_object('arrived', arrived);
end;
$$;

revoke all on function public.support_visitor_seen(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.support_visitor_seen(uuid, text, jsonb) to chatbot_api;

create or replace function public.support_chat(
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
    ai_profile jsonb;
    staff_profile jsonb;
    actor jsonb;
    events jsonb;
    ai_enabled boolean;
    visitor_view boolean := action in ('visitor', 'read_visitor');
begin
    if action = 'visitor' then
        insert into public.support_conversations (visitor_key, site)
        values (support_chat.visitor_key, site_name)
        on conflict on constraint support_conversations_visitor_key_key do nothing;
    end if;

    if visitor_view then
        select * into chat from public.support_conversations c
        where c.visitor_key = support_chat.visitor_key for update;
    else
        select * into chat from public.support_conversations c
        where c.id = support_chat.conversation_id for update;
    end if;

    if not found then
        if action = 'read_visitor' then
            return '{"mode":"ai","status":"open","revision":0,"messages":[]}'::jsonb;
        end if;
        return '{"error":"not_found"}'::jsonb;
    end if;

    select jsonb_build_object('name', b.name, 'avatar', b.avatar), b.active_webhook is not null
    into ai_profile, ai_enabled from public.support_bots b where b.id = chat.bot_id;
    ai_profile := coalesce(ai_profile, '{"name":"AI assistant"}'::jsonb);
    select jsonb_build_object('name', p.display_name, 'avatar', p.avatar)
    into staff_profile from public.support_agent_profiles p
    where p.bot_id = chat.bot_id and p.email = coalesce(
        case when action <> 'release' then staff_email end, chat.agent_email);
    staff_profile := coalesce(staff_profile, '{"name":"Support agent"}'::jsonb);

    if action = 'typing' then
        if chat.mode = 'human' and chat.revision::text = content then
            update public.support_conversations c set typing_actor = staff_profile - 'avatar',
                typing_until = now() + interval '6 seconds' where c.id = chat.id;
        end if;
        return '{"ok":true}'::jsonb;
    end if;

    if action = 'visitor' then
        if exists (select 1 from public.support_messages m where m.conversation_id = chat.id and m.id = message_id) then
            null;
        elsif chat.mode = 'ai' and chat.ai_until > now() then
            return '{"error":"ai_busy"}'::jsonb;
        else
            author_role := 'visitor';
            chat.status := 'open';
            if chat.mode = 'ai' then
                chat.ai_request := message_id;
                chat.ai_until := now() + interval '125 seconds';
                dispatch := true;
            end if;
        end if;
    elsif action = 'join' and chat.mode = 'ai' then
        chat.mode := 'human';
        chat.status := 'open';
        chat.ai_request := null;
        chat.ai_until := null;
        chat.agent_email := staff_email;
        chat.agent_profile := staff_profile;
        events := case when ai_enabled then jsonb_build_array(
            jsonb_build_object('kind', 'left', 'actor', ai_profile),
            jsonb_build_object('kind', 'joined', 'actor', staff_profile)
        ) else jsonb_build_array(jsonb_build_object('kind', 'joined', 'actor', staff_profile)) end;
        author_role := 'system';
        content := 'A support agent joined the chat.';
    elsif action = 'release' and chat.mode = 'human' then
        chat.mode := 'ai';
        chat.agent_email := null;
        events := jsonb_build_array(jsonb_build_object('kind', 'left', 'actor', coalesce(chat.agent_profile, staff_profile)));
        if ai_enabled then
            events := events || jsonb_build_array(jsonb_build_object('kind', 'joined', 'actor', ai_profile));
        end if;
        chat.agent_profile := null;
        author_role := 'system';
        content := 'The AI assistant is available again.';
    elsif action = 'reply' then
        if chat.mode <> 'human' then
            return '{"error":"join_first"}'::jsonb;
        end if;
        if not exists (select 1 from public.support_messages m where m.conversation_id = chat.id and m.id = message_id) then
            author_role := 'agent';
            actor := staff_profile - 'avatar';
        end if;
    elsif action = 'note' then
        if not exists (select 1 from public.support_messages m where m.conversation_id = chat.id and m.id = message_id) then
            author_role := 'note';
            actor := staff_profile - 'avatar';
        end if;
    elsif action = 'close' and chat.status = 'open' then
        if chat.mode = 'human' then
            events := jsonb_build_array(jsonb_build_object('kind', 'left', 'actor', coalesce(chat.agent_profile, staff_profile)));
        end if;
        chat.status := 'closed';
        chat.mode := 'ai';
        chat.agent_email := null;
        chat.agent_profile := null;
        chat.ai_request := null;
        chat.ai_until := null;
        author_role := 'system';
        content := 'This conversation was closed.';
    elsif action = 'reopen' and chat.status = 'closed' then
        chat.status := 'open';
        author_role := 'system';
        content := 'This conversation was reopened.';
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
        if action = 'ai_reply' then actor := ai_profile - 'avatar'; end if;
    end if;

    if author_role is not null then
        update public.support_conversations c set
            mode = chat.mode, status = chat.status, revision = chat.revision + 1, updated_at = now(),
            preview = case when author_role = 'note' then c.preview else left(content, 160) end,
            last_visitor_revision = case when author_role = 'visitor' then chat.revision + 1 else c.last_visitor_revision end,
            ai_request = chat.ai_request, ai_until = chat.ai_until,
            agent_email = chat.agent_email, agent_profile = chat.agent_profile,
            typing_actor = case when action in ('join', 'release', 'reply', 'close') then null else chat.typing_actor end,
            typing_until = case when action in ('join', 'release', 'reply', 'close') then null else chat.typing_until end
        where c.id = chat.id returning * into chat;

        insert into public.support_messages (conversation_id, sequence, id, role, text, actor, events)
        values (chat.id, chat.revision, coalesce(message_id, gen_random_uuid()), author_role, content, actor, events);
    end if;

    if action in ('ai_reply', 'ai_error') then
        return '{"saved":true}'::jsonb;
    end if;

    select jsonb_build_object(
        'mode', chat.mode,
        'status', chat.status,
        'rating', chat.rating,
        'revision', chat.revision,
        'pending', coalesce(chat.ai_until > now(), false),
        'agent', case when chat.mode = 'human' then coalesce(chat.agent_profile, staff_profile) - 'avatar' end,
        'typingAgent', case when chat.mode = 'human' and chat.typing_until > now() then chat.typing_actor end,
        'messages', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'text', m.text, 'at', m.at, 'actor', m.actor, 'events', m.events)
            order by m.sequence) filter (where m.id is not null and not (visitor_view and m.role = 'note')), '[]'::jsonb)
    ) into result from public.support_messages m where m.conversation_id = chat.id;

    if not visitor_view then
        result := result || jsonb_build_object('id', chat.id, 'site', chat.site, 'agentEmail', chat.agent_email);
    end if;
    if dispatch then
        result := result || jsonb_build_object('dispatchId', chat.id, 'dispatchSite', chat.site);
    end if;
    return result;
end;
$$;

commit;
