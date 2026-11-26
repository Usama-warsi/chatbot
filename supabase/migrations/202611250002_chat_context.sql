begin;

create function public.support_ai_context(conversation_id uuid, message_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
    ownership jsonb;
    history jsonb;
begin
    -- The existing ownership check holds the conversation row lock until this call ends.
    ownership := public.support_chat('ai_check', conversation_id => conversation_id, message_id => message_id);
    if (ownership->>'allowed')::boolean is distinct from true then
        return '{"allowed":false}'::jsonb;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('role', recent.role, 'text', recent.text)
        order by recent.sequence), '[]'::jsonb)
    into history
    from (
        select m.sequence, m.role, left(m.text, 1200) as text
        from public.support_messages m
        join public.support_messages current_message
          on current_message.conversation_id = m.conversation_id
         and current_message.id = support_ai_context.message_id
        where m.conversation_id = support_ai_context.conversation_id
          and m.sequence < current_message.sequence
          and m.role in ('visitor', 'agent', 'ai')
        order by m.sequence desc
        limit 16
    ) recent;

    return jsonb_build_object('allowed', true, 'history', history);
end;
$$;

revoke all on function public.support_ai_context(uuid, uuid) from public, anon, authenticated;
grant execute on function public.support_ai_context(uuid, uuid) to service_role;

commit;
