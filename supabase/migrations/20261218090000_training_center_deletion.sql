-- Suppression du compte d'un centre de formation depuis Paramètres, comme
-- pour les candidats (profile_status) et les entreprises (company_status) :
-- statut « deleted » + date de suppression définitive à 30 jours. Le statut
-- n'est plus « verified », donc les formations du centre ne sont plus
-- publiques (can_view_training). La connexion est ensuite refusée (signin).
-- Le statut étant réservé à l'administration (trigger guard), le centre passe
-- par la fonction request_training_center_deletion(), en security definer.
-- Idempotent.

alter table public.training_centers
	drop constraint if exists training_centers_status_check;
alter table public.training_centers
	add constraint training_centers_status_check
	check (status in ('pending', 'verified', 'rejected', 'suspended', 'deleted'));

alter table public.training_centers
	add column if not exists deletion_date timestamptz;

create or replace function public.request_training_center_deletion()
returns void
language sql
security definer
set search_path = public
as $$
	update public.training_centers
	set status = 'deleted',
		deletion_date = now() + interval '30 days'
	where id = auth.uid()
		and status <> 'deleted';
$$;

revoke all on function public.request_training_center_deletion() from public, anon;
grant execute on function public.request_training_center_deletion() to authenticated;
