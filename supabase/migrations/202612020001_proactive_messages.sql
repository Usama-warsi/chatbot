-- Proactive messages the widget shows after a visitor has been on the website for a while.
-- The greeting and the proactive messages a visitor saw are saved with their first message,
-- so the transcript shows them without creating a chat for every visitor.

begin;

alter table public.support_bots add column nudges jsonb not null default '[]';

drop function public.support_bot_visitor(uuid, text, text, uuid, text, text, boolean);

create function public.support_bot_visitor(
    bot_id uuid,
    action text,
    visitor_key text,
    message_id uuid default null,
    content text default null,
    site_name text default null,
    use_ai boolean default true,
    intro jsonb default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
    result jsonb;
    chat public.support_conversations%rowtype;
    ai_actor jsonb;
    line jsonb;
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

    -- Intro messages only start a new transcript, before the visitor's first message.
    if action = 'visitor' and jsonb_typeof(intro) = 'array' and jsonb_array_length(intro) > 0 then
        select * into chat from public.support_conversations c
        where c.visitor_key = support_bot_visitor.visitor_key for update;
        if chat.revision = 0 then
            select jsonb_build_object('name', b.name) into ai_actor
            from public.support_bots b where b.id = support_bot_visitor.bot_id;
            for line in select value from jsonb_array_elements(intro) loop
                chat.revision := chat.revision + 1;
                insert into public.support_messages (conversation_id, sequence, id, role, text, actor, at)
                values (chat.id, chat.revision, gen_random_uuid(), 'ai', line->>'text', ai_actor,
                    coalesce((line->>'at')::timestamptz, now()));
            end loop;
            update public.support_conversations c set revision = chat.revision where c.id = chat.id;
        end if;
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

revoke all on function public.support_bot_visitor(uuid, text, text, uuid, text, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.support_bot_visitor(uuid, text, text, uuid, text, text, boolean, jsonb) to chatbot_api;

commit;
