begin;

-- auto_open: the widget opens on every page load. quick_replies: [{id, label, keywords[], answer}]
-- answered from the database instead of the AI webhook.
alter table public.support_bots
    add column auto_open boolean not null default false,
    add column quick_replies jsonb not null default '[]';

commit;
