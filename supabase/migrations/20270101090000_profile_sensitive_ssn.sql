-- Numéro de sécurité sociale : sorti de `profiles` (lisible par toute entreprise ou
-- tout centre en relation via can_read_profile) vers une table dédiée, lisible
-- seulement par le titulaire et les admins.
-- L'entreprise le reçoit uniquement dans l'instantané du contrat (candidate_snapshot),
-- rempli en base par trigger quand le contrat correspond à une vraie candidature.
-- Les applis existantes continuent d'écrire profiles.social_security_number :
-- un trigger déplace la valeur dans profile_sensitive et vide la colonne.
-- Idempotente.

-- 1. Table dédiée
create table if not exists public.profile_sensitive (
	id uuid primary key references public.profiles(id) on delete cascade,
	social_security_number text,
	updated_at timestamptz not null default now()
);

alter table public.profile_sensitive enable row level security;

drop policy if exists "Données sensibles lisibles par le titulaire" on public.profile_sensitive;
create policy "Données sensibles lisibles par le titulaire"
	on public.profile_sensitive for select
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin());

drop policy if exists "Données sensibles modifiables par le titulaire" on public.profile_sensitive;
create policy "Données sensibles modifiables par le titulaire"
	on public.profile_sensitive for all
	to authenticated
	using (id = auth.uid() or public.is_wesafe_admin())
	with check (id = auth.uid() or public.is_wesafe_admin());

revoke all on public.profile_sensitive from anon;

-- 2. Reprise des numéros existants
insert into public.profile_sensitive (id, social_security_number)
select id, social_security_number
from public.profiles
where nullif(trim(social_security_number), '') is not null
on conflict (id) do update
	set social_security_number = excluded.social_security_number,
		updated_at = now();

-- 3. Écritures dans profiles.social_security_number → profile_sensitive
create or replace function public.profiles_move_ssn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if new.social_security_number is not null then
		if nullif(trim(new.social_security_number), '') is not null then
			insert into public.profile_sensitive (id, social_security_number)
			values (new.id, trim(new.social_security_number))
			on conflict (id) do update
				set social_security_number = excluded.social_security_number,
					updated_at = now();
		end if;
		new.social_security_number := null;
	end if;
	return new;
end;
$$;

-- AFTER INSERT pour respecter la clé étrangère (la ligne profiles doit exister),
-- BEFORE UPDATE pour vider la colonne dans la même écriture.
create or replace function public.profiles_move_ssn_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if nullif(trim(new.social_security_number), '') is not null then
		insert into public.profile_sensitive (id, social_security_number)
		values (new.id, trim(new.social_security_number))
		on conflict (id) do update
			set social_security_number = excluded.social_security_number,
				updated_at = now();
		update public.profiles set social_security_number = null where id = new.id;
	end if;
	return null;
end;
$$;

drop trigger if exists profiles_move_ssn on public.profiles;
create trigger profiles_move_ssn
	before update of social_security_number on public.profiles
	for each row execute function public.profiles_move_ssn();

drop trigger if exists profiles_move_ssn_after_insert on public.profiles;
create trigger profiles_move_ssn_after_insert
	after insert on public.profiles
	for each row execute function public.profiles_move_ssn_after_insert();

-- 4. Vider la colonne historique
update public.profiles set social_security_number = null where social_security_number is not null;

-- 5. Contrats : seulement pour une vraie candidature entre les deux parties
create or replace function public.contract_matches_application(
	p_apply uuid,
	p_company uuid,
	p_candidate uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1
		from public.applications a
		left join public.jobs j on j.id = a.job_id
		where a.id = p_apply
			and a.candidate_id = p_candidate
			and (a.company_id = p_company or j.company_id = p_company)
	);
$$;

drop policy if exists "Enable insert for authenticated users only" on public.contracts;
drop policy if exists "Contrat créé par l'entreprise de la candidature" on public.contracts;
create policy "Contrat créé par l'entreprise de la candidature"
	on public.contracts for insert
	to authenticated
	with check (
		(company_id = auth.uid() and public.contract_matches_application(apply_id, company_id, candidate_id))
		or public.is_wesafe_admin()
	);

drop policy if exists "Allow companies to update their own contracts" on public.contracts;
create policy "Allow companies to update their own contracts"
	on public.contracts for update
	to authenticated
	using ((select auth.uid()) = company_id or public.is_super_admin())
	with check (
		((select auth.uid()) = company_id and public.contract_matches_application(apply_id, company_id, candidate_id))
		or public.is_super_admin()
	);

drop policy if exists "Candidates can update their own contracts" on public.contracts;
create policy "Candidates can update their own contracts"
	on public.contracts for update
	to authenticated
	using ((select auth.uid()) = candidate_id or public.is_super_admin())
	with check (
		((select auth.uid()) = candidate_id and public.contract_matches_application(apply_id, company_id, candidate_id))
		or public.is_super_admin()
	);

-- 6. Instantané du contrat : numéro ajouté en base, jamais lu par l'entreprise ailleurs
create or replace function public.contracts_snapshot_ssn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_ssn text;
begin
	if new.candidate_snapshot is null or jsonb_typeof(new.candidate_snapshot) <> 'object' then
		return new;
	end if;
	if tg_op = 'UPDATE'
		and new.candidate_snapshot is not distinct from old.candidate_snapshot
		and new.candidate_id is not distinct from old.candidate_id then
		return new;
	end if;

	-- Jamais un numéro fourni par le client
	new.candidate_snapshot := new.candidate_snapshot - 'social_security_number';

	if public.contract_matches_application(new.apply_id, new.company_id, new.candidate_id) then
		select social_security_number into v_ssn
		from public.profile_sensitive
		where id = new.candidate_id;
		if v_ssn is not null then
			new.candidate_snapshot := new.candidate_snapshot
				|| jsonb_build_object('social_security_number', v_ssn);
		end if;
	end if;
	return new;
end;
$$;

drop trigger if exists contracts_snapshot_ssn on public.contracts;
create trigger contracts_snapshot_ssn
	before insert or update of candidate_snapshot, candidate_id on public.contracts
	for each row execute function public.contracts_snapshot_ssn();
