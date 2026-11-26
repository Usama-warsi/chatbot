begin;

create policy chatbot_api_read_conversations
    on public.support_conversations for select to chatbot_api
    using (true);

create policy chatbot_api_create_conversations
    on public.support_conversations for insert to chatbot_api
    with check (true);

create policy chatbot_api_update_conversations
    on public.support_conversations for update to chatbot_api
    using (true) with check (true);

create policy chatbot_api_read_messages
    on public.support_messages for select to chatbot_api
    using (true);

create policy chatbot_api_create_messages
    on public.support_messages for insert to chatbot_api
    with check (true);

revoke update on public.support_messages from chatbot_api;

commit;
