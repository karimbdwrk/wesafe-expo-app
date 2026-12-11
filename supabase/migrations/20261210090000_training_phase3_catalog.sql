-- =============================================================================
-- WeSafe — Phase 3 : catalogue de formations (côté centre)
-- Deux fonctions de lecture pour l'app du centre. Le centre ne voit pas les
-- documents des formateurs (pièce d'identité…) : ces fonctions lui donnent
-- uniquement le résultat des règles de vérification, pour ses propres données.
-- Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- 1. Visibilité publique des formations du centre connecté :
--    publiable ou non, et pourquoi (centre non vérifié, formateurs bloquants).
create or replace function public.center_training_visibility()
returns table (
	training_id uuid,
	publishable boolean,
	center_verified boolean,
	blocking_trainers uuid[]
)
language sql
stable
security definer
set search_path = public
as $$
	select
		t.id,
		public.training_is_publishable(t.id),
		public.center_is_verified(t.center_id),
		coalesce(
			array(
				select tt.trainer_id
				from public.training_trainers tt
				where tt.training_id = t.id
					and not (
						public.center_has_active_trainer(t.center_id, tt.trainer_id)
						and public.trainer_is_verified_for(tt.trainer_id, t.category_code)
					)
			),
			'{}'
		)
	from public.trainings t
	where t.center_id = auth.uid();
$$;

revoke execute on function public.center_training_visibility() from public, anon;
grant execute on function public.center_training_visibility() to authenticated;

-- 2. Formateurs rattachés (actifs) au centre connecté, et s'ils sont vérifiés
--    pour une catégorie donnée (identité + catégorie) : sert à l'assignation.
create or replace function public.center_trainers_for_category(p_category text)
returns table (trainer_id uuid, verified boolean)
language sql
stable
security definer
set search_path = public
as $$
	select ct.trainer_id, public.trainer_is_verified_for(ct.trainer_id, p_category)
	from public.center_trainers ct
	where ct.center_id = auth.uid()
		and ct.status = 'active';
$$;

revoke execute on function public.center_trainers_for_category(text) from public, anon;
grant execute on function public.center_trainers_for_category(text) to authenticated;

commit;
