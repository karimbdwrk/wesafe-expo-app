-- Journal des emails envoyés par le formulaire de contact (send-contact-email).
-- Sert à limiter les envois : le formulaire est public, sans session.
--   kind = 'admin' : message transmis à la boîte de contact
--   kind = 'ack'   : accusé de réception envoyé à l'expéditeur
-- Écrit et lu uniquement par la fonction (clé service role) : RLS sans policy.

create table if not exists public.contact_email_log (
	id bigint generated always as identity primary key,
	email text not null,
	kind text not null check (kind in ('admin', 'ack')),
	sent_at timestamptz not null default now()
);

create index if not exists contact_email_log_email_sent_at_idx
	on public.contact_email_log (email, sent_at desc);

create index if not exists contact_email_log_kind_sent_at_idx
	on public.contact_email_log (kind, sent_at desc);

alter table public.contact_email_log enable row level security;

revoke all on public.contact_email_log from anon, authenticated;
