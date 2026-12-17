-- =============================================================================
-- Liste de tâches personnelle de l'accueil du dashboard web
-- =============================================================================
-- Entreprises, centres de formation et super admin : pense-bête privé, visible
-- uniquement par son auteur (lecture et écriture), synchronisé entre appareils.
-- Les comptes de démo ont leurs propres tâches, effacées à chaque réinitialisation.
-- =============================================================================

create table if not exists public.dashboard_todos (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	title text not null check (char_length(btrim(title)) between 1 and 200),
	done boolean not null default false,
	created_at timestamptz not null default now(),
	completed_at timestamptz
);

create index if not exists dashboard_todos_user_idx on public.dashboard_todos (user_id, created_at);

alter table public.dashboard_todos enable row level security;

drop policy if exists dashboard_todos_owner on public.dashboard_todos;
create policy dashboard_todos_owner on public.dashboard_todos
	for all to authenticated
	using (user_id = (select auth.uid()))
	with check (user_id = (select auth.uid()));

-- Garde-fou : 200 tâches par compte au plus
create or replace function public.dashboard_todos_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if (select count(*) from public.dashboard_todos where user_id = new.user_id) >= 200 then
		raise exception 'Vous avez atteint 200 tâches : supprimez-en quelques-unes.' using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists dashboard_todos_limit on public.dashboard_todos;
create trigger dashboard_todos_limit before insert on public.dashboard_todos
	for each row execute function public.dashboard_todos_limit();

-- completed_at suit la case cochée
create or replace function public.dashboard_todos_completed_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if new.done and (tg_op = 'INSERT' or not old.done) then
		new.completed_at := now();
	elsif not new.done then
		new.completed_at := null;
	end if;
	return new;
end;
$$;

drop trigger if exists dashboard_todos_completed_at on public.dashboard_todos;
create trigger dashboard_todos_completed_at before insert or update of done on public.dashboard_todos
	for each row execute function public.dashboard_todos_completed_at();

grant select, insert, update, delete on public.dashboard_todos to authenticated;

-- Démo : la réinitialisation (manuelle ou de nuit) efface aussi les tâches des
-- comptes de démo, pour que le prospect suivant reparte d'une liste vide.
do $$
begin
	if to_regprocedure('public.demo_reset()') is null then
		return;
	end if;

	create or replace function public.demo_reset()
	returns void
	language plpgsql
	security definer
	set search_path = public, extensions
	as $fn$
	begin
		perform public.demo_clear_data();
		delete from public.dashboard_todos where public.is_demo_id(user_id);
		perform public.demo_restore_accounts();
		perform public.demo_seed();
		perform public.demo_apply_ban();
		update public.demo_settings set last_reset_at = now(), updated_at = now() where id;
	end;
	$fn$;

	revoke execute on function public.demo_reset() from public, anon, authenticated;
	grant execute on function public.demo_reset() to service_role;
end;
$$;
