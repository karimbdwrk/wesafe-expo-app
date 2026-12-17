-- =============================================================================
-- Pense-bête du dashboard web : échéance et priorité
-- =============================================================================
-- Complète 20270107090000_dashboard_todos :
--   • échéance facultative : une date, et une heure seulement si la date est posée
--     (heure locale de l'utilisateur, sans fuseau : c'est un pense-bête personnel) ;
--   • 4 niveaux de priorité, calqués sur la matrice d'Eisenhower :
--       1 = urgent et important        (à faire maintenant)
--       2 = important, pas urgent       (à planifier)
--       3 = urgent, pas important       (à traiter vite)
--       4 = ni urgent ni important      (plus tard)
--     null = pas encore classée.
-- =============================================================================

alter table public.dashboard_todos
	add column if not exists priority smallint,
	add column if not exists due_date date,
	add column if not exists due_time time;

do $$
begin
	if not exists (select 1 from pg_constraint where conname = 'dashboard_todos_priority_check') then
		alter table public.dashboard_todos
			add constraint dashboard_todos_priority_check check (priority between 1 and 4);
	end if;
	if not exists (select 1 from pg_constraint where conname = 'dashboard_todos_due_time_check') then
		alter table public.dashboard_todos
			add constraint dashboard_todos_due_time_check check (due_time is null or due_date is not null);
	end if;
end;
$$;
