-- =============================================================================
-- Relances des dossiers incomplets : tâche planifiée
-- =============================================================================
-- À exécuter APRÈS 20270119090000_onboarding_reminders.sql, une fois la liste
-- des relances vérifiée :
--   select account_type, name, created_at, step, items from public.onboarding_reminders_due();
-- Tous les jours à 9 h (UTC), soit 10 h ou 11 h à Paris. Idempotente.
-- Pour arrêter les relances : select cron.unschedule('onboarding-reminders');
-- =============================================================================

select cron.unschedule(jobid) from cron.job where jobname = 'onboarding-reminders';

select cron.schedule(
	'onboarding-reminders',
	'0 9 * * *',
	$$select public.send_onboarding_reminders()$$
);
