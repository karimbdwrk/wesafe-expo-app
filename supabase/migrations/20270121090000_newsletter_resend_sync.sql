-- =============================================================================
-- Newsletter : synchronisation de newsletter_subscribers avec Resend
-- =============================================================================
-- À chaque ajout, modification ou suppression d'un abonné, pg_net appelle
-- l'Edge Function sync-newsletter-contact, qui crée / met à jour le contact
-- Resend (segment « Newsletter WeSafe », propriété « role ») ou le supprime.
-- Sens inverse (désinscription par le lien d'un Broadcast, contact supprimé
-- dans Resend) : webhook Resend vers la même fonction, qui supprime la ligne.
--
-- Même principe que 20270119090200 : le secret n'est pas versionné.
-- Remplacer __WEBHOOK_SECRET__ par la valeur du secret WEBHOOK_SECRET des
-- Edge Functions avant d'exécuter. Idempotente.
-- Un échec d'appel n'empêche jamais l'écriture (warning seulement).
-- Réponses : select * from net._http_response order by created desc;
-- =============================================================================

create or replace function public.call_sync_newsletter_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	perform net.http_post(
		url := 'https://hzvbylhdptwgblpdondm.supabase.co/functions/v1/sync-newsletter-contact',
		headers := jsonb_build_object(
			'Content-Type', 'application/json',
			'x-webhook-secret', '__WEBHOOK_SECRET__'
		),
		body := jsonb_build_object(
			'type', TG_OP,
			'table', TG_TABLE_NAME,
			'schema', TG_TABLE_SCHEMA,
			'record', case when TG_OP = 'DELETE' then null else to_jsonb(new) end,
			'old_record', case when TG_OP = 'INSERT' then null else to_jsonb(old) end
		),
		timeout_milliseconds := 5000
	);
	return coalesce(new, old);
exception when others then
	raise warning 'sync-newsletter-contact : %', sqlerrm;
	return coalesce(new, old);
end;
$$;

revoke execute on function public.call_sync_newsletter_contact() from public, anon, authenticated;

drop trigger if exists newsletter_subscribers_sync_resend on public.newsletter_subscribers;
create trigger newsletter_subscribers_sync_resend
	after insert or delete or update of email, role on public.newsletter_subscribers
	for each row execute function public.call_sync_newsletter_contact();
