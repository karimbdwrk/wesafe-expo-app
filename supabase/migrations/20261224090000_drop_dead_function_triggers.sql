-- Nettoyage : fonctions SQL qui appelaient des Edge Functions supprimées ou
-- un ancien format de send-push-notification. Aucune n'est plus active :
--   - handle_new_user() appelait on_signup (supprimée) ; plus reliée à aucun trigger
--   - handle_new_application_notification() + trigger désactivé trigger_on_new_application
--     appelaient send-push-notification avec un format qui est désormais refusé.
-- Les push de candidature passent par la table notifications (trigger on_notification_insert).
-- Idempotent : peut être réexécutée sans erreur.

drop trigger if exists trigger_on_new_application on public.applications;

drop function if exists public.handle_new_application_notification();

drop function if exists public.handle_new_user();
