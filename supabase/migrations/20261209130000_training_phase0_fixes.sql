-- =============================================================================
-- WeSafe — Correctifs de la phase 0 (à appliquer si la migration
-- 20261209120000_training_centers_phase0.sql a été exécutée avant ses
-- dernières corrections). Idempotent : peut être relancé sans risque.
-- =============================================================================

begin;

-- 1. Une formation sans formateur assigné reste publiable (le centre peut gérer
--    ses formateurs en interne). Si des formateurs sont assignés, chacun doit
--    être rattaché (actif) au centre et vérifié pour la catégorie.
create or replace function public.training_is_publishable(p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce((
		select t.status = 'published'
			and public.center_is_verified(t.center_id)
			and not exists (
				select 1 from public.training_trainers tt
				where tt.training_id = t.id
					and not (
						public.center_has_active_trainer(t.center_id, tt.trainer_id)
						and public.trainer_is_verified_for(tt.trainer_id, t.category_code)
					)
			)
		from public.trainings t
		where t.id = p_training
	), false);
$$;

-- 2. Documents : un seul document EN ATTENTE par type et par centre, pour
--    pouvoir renouveler l'attestation URSSAF avant l'échéance de l'ancienne.
drop index if exists public.training_center_documents_current_uidx;
create unique index if not exists training_center_documents_pending_uidx
	on public.training_center_documents (center_id, type)
	where status = 'pending';

-- 3. Trigger des documents : trainer_documents n'a pas de colonne « type »
--    (PL/pgSQL n'évalue pas AND en court-circuit → IF imbriqués).
create or replace function public.training_documents_guard()
returns trigger
language plpgsql
as $$
begin
	if tg_table_name = 'training_center_documents' then
		if (to_jsonb(new) ->> 'type') = 'urssaf'
			and new.expires_at is null
			and new.issued_at is not null then
			new.expires_at := (new.issued_at + interval '6 months')::date;
		end if;
	end if;

	if public.training_is_privileged() then
		if tg_op = 'UPDATE' and new.status is distinct from old.status
			and new.status in ('verified', 'rejected') then
			new.reviewed_at := now();
			new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
		end if;
		return new;
	end if;

	if tg_op = 'INSERT' then
		new.status := 'pending';
		new.rejection_reason := null;
		new.reviewed_by := null;
		new.reviewed_at := null;
		return new;
	end if;

	if old.status <> 'pending' then
		raise exception 'Ce document a déjà été examiné : envoyez-en un nouveau.' using errcode = '42501';
	end if;
	if new.status is distinct from old.status
		or new.rejection_reason is distinct from old.rejection_reason
		or new.reviewed_by is distinct from old.reviewed_by
		or new.reviewed_at is distinct from old.reviewed_at then
		raise exception 'Champ réservé à l''administration WeSafe.' using errcode = '42501';
	end if;
	if (tg_table_name = 'training_center_documents'
			and (to_jsonb(new) ->> 'center_id') is distinct from (to_jsonb(old) ->> 'center_id'))
		or (tg_table_name = 'trainer_documents'
			and (to_jsonb(new) ->> 'trainer_id') is distinct from (to_jsonb(old) ->> 'trainer_id')) then
		raise exception 'Le propriétaire d''un document ne peut pas changer.' using errcode = '42501';
	end if;
	return new;
end;
$$;

commit;
