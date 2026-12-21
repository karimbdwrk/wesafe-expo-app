-- =============================================================================
-- Appel de l'Edge Function send-training-email (emails des notifications)
-- =============================================================================
-- Le projet n'a pas le schéma supabase_functions (anciens Database Webhooks) :
-- l'appel passe directement par pg_net, avec le même contenu qu'un webhook
-- ({ type, table, schema, record, old_record }), à chaque INSERT sur
--   • public.notifications     → emails des notifications (formation, relances
--                                  des dossiers incomplets « onboarding_reminder »…) ;
--   • public.trainer_invitations → email d'invitation d'un formateur.
-- La fonction vérifie l'en-tête x-webhook-secret = secret WEBHOOK_SECRET des
-- Edge Functions (supabase secrets set WEBHOOK_SECRET=…).
--
-- APPLIQUÉE À LA MAIN le 21/12/2026 avec la vraie valeur du secret.
-- Le secret n'est pas versionné : remplacer __WEBHOOK_SECRET__ avant toute
-- réexécution, avec la même valeur que WEBHOOK_SECRET.
-- Un échec d'appel n'empêche jamais l'insertion (warning seulement).
-- Réponses des appels : select * from net._http_response order by created desc;
-- =============================================================================

create or replace function public.call_send_training_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	perform net.http_post(
		url := 'https://hzvbylhdptwgblpdondm.supabase.co/functions/v1/send-training-email',
		headers := jsonb_build_object(
			'Content-Type', 'application/json',
			'x-webhook-secret', '__WEBHOOK_SECRET__'
		),
		body := jsonb_build_object(
			'type', TG_OP,
			'table', TG_TABLE_NAME,
			'schema', TG_TABLE_SCHEMA,
			'record', to_jsonb(new),
			'old_record', null
		),
		timeout_milliseconds := 5000
	);
	return new;
exception when others then
	-- Un problème d'envoi ne doit jamais empêcher la notification d'être créée
	raise warning 'send-training-email : %', sqlerrm;
	return new;
end;
$$;

revoke execute on function public.call_send_training_email() from public, anon, authenticated;

drop trigger if exists notifications_send_training_email on public.notifications;
create trigger notifications_send_training_email
	after insert on public.notifications
	for each row execute function public.call_send_training_email();

drop trigger if exists trainer_invitations_send_training_email on public.trainer_invitations;
create trigger trainer_invitations_send_training_email
	after insert on public.trainer_invitations
	for each row execute function public.call_send_training_email();
