-- Platform staff beside the main administrators in SUPPORT_ADMIN_EMAILS.
-- Admins manage every company, its users and other platform staff; moderators view and create companies.

begin;

create table public.support_platform_staff (
    email text primary key check (email = lower(email)),
    role text not null check (role in ('admin', 'moderator')),
    added_by text,
    created_at timestamptz not null default now()
);

alter table public.support_platform_staff enable row level security;
revoke all on public.support_platform_staff from public, anon, authenticated;
grant select, insert, update, delete on public.support_platform_staff to chatbot_api;
create policy chatbot_api_platform_staff on public.support_platform_staff to chatbot_api using (true) with check (true);

commit;
