-- Publication d'offre impossible : « infinite recursion detected in policy for
-- relation "jobs" » (42P17).
--
-- La politique d'insertion limit_jobs_without_subscription (créée hors repo)
-- compte les offres du mois avec une sous-requête sur jobs. Depuis les
-- politiques restrictives du bac à sable de démo (20270105090000), dont les
-- expressions contiennent des sous-requêtes, PostgreSQL voit jobs réentrer dans
-- ses propres politiques et refuse toute insertion par une entreprise.
--
-- Correctif : même règle, mais le comptage passe par une fonction SECURITY
-- DEFINER (pas de RLS réappliquée sur jobs). Comportement inchangé.
--
-- Idempotente.

create or replace function public.company_jobs_created_this_month(p_company uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
	select count(*)
	from public.jobs j
	where j.company_id = p_company
		and date_trunc('month', j.created_at) = date_trunc('month', now());
$$;

revoke all on function public.company_jobs_created_this_month(uuid) from public;
grant execute on function public.company_jobs_created_this_month(uuid) to authenticated;

drop policy if exists limit_jobs_without_subscription on public.jobs;
create policy limit_jobs_without_subscription on public.jobs
	for insert
	with check (
		company_id = auth.uid()
		and (
			exists (
				select 1 from public.subscriptions s
				where s.company_id = jobs.company_id
					and s.current_period_end > now()
			)
			or public.company_jobs_created_this_month(company_id) < 3
		)
	);
