-- =============================================================================
-- Bac à sable de démo : plus d'exception pour les admins en lecture
-- =============================================================================
-- Règle : les données de démo ne sont visibles QUE par un compte de démo
-- connecté (et seulement si la démo est activée). Un visiteur, un vrai compte
-- ou un admin connecté (y compris sur les pages publiques du site, qui lisent
-- avec la session du navigateur) ne voit aucune donnée de démo.
-- Le super admin pilote la démo par /dashboard/demo (routes service role,
-- non concernées par la RLS).
-- Remplace les politiques demo_sandbox_read_* de 20270104090000_demo_sandbox.
-- =============================================================================

do $$
declare
	r record;
	v_name text;
	v_expr text;
begin
	for r in
		select * from (values
			('profiles', 'id'),
			('companies', 'id'),
			('jobs', 'company_id'),
			('applications', 'candidate_id'),
			('applications', 'company_id'),
			('contracts', 'company_id'),
			('contracts', 'candidate_id'),
			('profilelist', 'company_id'),
			('wishlists', 'profile_id'),
			('procards', 'profile_id'),
			('experiences', 'profile_id'),
			('user_cnaps_cards', 'user_id'),
			('user_diplomas', 'user_id'),
			('user_certifications', 'user_id'),
			('training_centers', 'id'),
			('trainings', 'center_id'),
			('training_sessions', 'public.demo_training_center(training_id)'),
			('training_bookings', 'candidate_id'),
			('trainers', 'id'),
			('center_trainers', 'center_id'),
			('trainer_job_offers', 'center_id'),
			('trainer_job_applications', 'candidate_id')
		) as t(tbl, owner_expr)
	loop
		continue when to_regclass('public.' || r.tbl) is null;
		continue when r.owner_expr !~ '\(' and not exists (
			select 1 from information_schema.columns
			where table_schema = 'public' and table_name = r.tbl and column_name = r.owner_expr
		);

		v_name := 'demo_sandbox_read_' || regexp_replace(r.owner_expr, '\W.*$', '');
		-- Même monde que l'appelant ; une ligne de démo exige en plus la démo activée
		v_expr := format(
			'public.is_demo_id(%1$s) = (select public.is_demo_viewer()) and (not public.is_demo_id(%1$s) or (select public.demo_enabled()))',
			r.owner_expr
		);
		execute format('drop policy if exists %I on public.%I', v_name, r.tbl);
		execute format(
			'create policy %I on public.%I as restrictive for select to anon, authenticated using (%s)',
			v_name, r.tbl, v_expr
		);
	end loop;
end;
$$;
