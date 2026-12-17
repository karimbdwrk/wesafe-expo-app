-- =============================================================================
-- Depuis la migration 20270104090000_demo_sandbox : préférer « Désactiver » ou
-- « Réinitialiser » depuis le site (super admin > Démo).
-- Suppression des données de démo (captures App Store / Play Store)
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase après les captures.
-- Supprime tout ce dont l'id commence par de300000- : comptes, profils,
-- entreprises, centre, offres, formations, candidatures, messages,
-- notifications, ainsi que les candidatures et favoris de vrais utilisateurs
-- sur les offres de démo. Les tables liées aux comptes auth (activité,
-- présence, jetons push, sessions) sont vidées par cascade.
-- =============================================================================

begin;

-- Candidatures à supprimer : celles des comptes de démo et celles de vrais
-- candidats sur les offres de démo
create temp table demo_apps on commit drop as
select id from public.applications
where id::text like 'de300000-%' or job_id::text like 'de300000-%'
	or candidate_id::text like 'de300000-%' or company_id::text like 'de300000-%';

delete from public.contracts
where apply_id in (select id from demo_apps)
	or job_id::text like 'de300000-%' or company_id::text like 'de300000-%' or candidate_id::text like 'de300000-%';
delete from public.messages where apply_id in (select id from demo_apps);
delete from public.application_status_events where application_id in (select id from demo_apps);
delete from public.notifications where recipient_id::text like 'de300000-%' or entity_id::text like 'de300000-%';
delete from public.applications where id in (select id from demo_apps);
delete from public.wishlists where profile_id::text like 'de300000-%' or job_id::text like 'de300000-%';
delete from public.profilelist where company_id::text like 'de300000-%' or candidate_id::text like 'de300000-%';
delete from public.procards where profile_id::text like 'de300000-%';
delete from public.transactions where company_id::text like 'de300000-%';
delete from public.training_bookings where candidate_id::text like 'de300000-%' or session_id::text like 'de300000-%';
delete from public.trainings where center_id::text like 'de300000-%';
delete from public.training_center_transactions where center_id::text like 'de300000-%';
delete from public.training_centers where id::text like 'de300000-%';
delete from public.jobs where company_id::text like 'de300000-%';
delete from public.companies where id::text like 'de300000-%';
delete from public.profiles where id::text like 'de300000-%';
delete from auth.identities where user_id::text like 'de300000-%';
delete from auth.users where id::text like 'de300000-%';

commit;
