begin;

alter table public.support_bots add column avatar text not null default '';
alter table public.support_conversations
    add column agent_profile jsonb,
    add column typing_actor jsonb,
    add column typing_until timestamptz;
alter table public.support_messages add column actor jsonb, add column events jsonb;

create table public.support_agent_profiles (
    bot_id uuid not null references public.support_bots(id) on delete cascade,
    email text not null check (email = lower(email)),
    display_name text not null,
    avatar text not null default '',
    primary key (bot_id, email)
);
alter table public.support_agent_profiles enable row level security;
revoke all on public.support_agent_profiles from public, anon, authenticated;
grant select, insert, update on public.support_agent_profiles to chatbot_api;
grant select on public.support_bots, public.support_agent_profiles to service_role;
create policy chatbot_api_agent_profiles on public.support_agent_profiles to chatbot_api
    using (true) with check (true);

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
            mode = chat.mode, revision = chat.revision + 1, updated_at = now(),
            preview = left(content, 160), ai_request = chat.ai_request,
            ai_until = chat.ai_until, agent_email = chat.agent_email, agent_profile = chat.agent_profile,
            typing_actor = case when action in ('join', 'release', 'reply') then null else chat.typing_actor end,
            typing_until = case when action in ('join', 'release', 'reply') then null else chat.typing_until end
        where c.id = chat.id returning * into chat;

        insert into public.support_messages (conversation_id, sequence, id, role, text, actor, events)
        values (chat.id, chat.revision, coalesce(message_id, gen_random_uuid()), author_role, content, actor, events);
    end if;

    if action in ('ai_reply', 'ai_error') then
        return '{"saved":true}'::jsonb;
    end if;

    select jsonb_build_object(
        'mode', chat.mode,
        'revision', chat.revision,
        'pending', coalesce(chat.ai_until > now(), false),
        'agent', case when chat.mode = 'human' then coalesce(chat.agent_profile, staff_profile) - 'avatar' end,
        'typingAgent', case when chat.mode = 'human' and chat.typing_until > now() then chat.typing_actor end,
        'messages', coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'text', m.text, 'at', m.at, 'actor', m.actor, 'events', m.events)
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

commit;
