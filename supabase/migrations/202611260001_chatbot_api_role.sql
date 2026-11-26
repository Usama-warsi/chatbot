-- A limited database role for the chatbot server, so it doesn't need the Supabase service-role key.
--
-- This Supabase also holds the Cynn CRM (clients, messages, files). The service-role key can read and change
-- all of it; this role can only use the support inbox tables and functions below.
--
-- After applying, create a key for this role (a JWT with "role":"chatbot_api" signed with the Supabase
-- JWT_SECRET) and use it as SUPABASE_SECRET_KEY in the chatbot's env. See README.

begin;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'chatbot_api') then
    create role chatbot_api nologin noinherit;
  end if;
end $$;

-- PostgREST connects as "authenticator" and switches to the role named in the key.
grant chatbot_api to authenticator;
grant usage on schema public to chatbot_api;

grant select, insert, update on public.support_conversations, public.support_messages to chatbot_api;
grant execute on function public.support_chat(text, text, uuid, uuid, text, text, text) to chatbot_api;
grant execute on function public.support_ai_context(uuid, uuid) to chatbot_api;

-- The chatbot never needs the CRM: make that explicit even if defaults change later.
revoke all on all tables in schema public from chatbot_api;
grant select, insert, update on public.support_conversations, public.support_messages to chatbot_api;

commit;
