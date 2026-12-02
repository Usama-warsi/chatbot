begin;

-- Optional image for the floating chat button; empty keeps the default icon.
alter table public.support_bots add column launcher_icon text not null default '';

commit;
