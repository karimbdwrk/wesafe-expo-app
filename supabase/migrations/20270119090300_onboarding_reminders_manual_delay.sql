-- =============================================================================
-- Relances des dossiers incomplets : une heure minimum entre deux relances
-- manuelles (bouton « Relancer » du back-office) d'un même compte
-- =============================================================================
-- Complète 20270119090000_onboarding_reminders.sql (même fonction, une
-- vérification en plus). Les relances automatiques gardent leurs règles
-- (3 jours d'écart minimum). Idempotente.
-- =============================================================================

create or replace function public.admin_send_onboarding_reminder(p_type text, p_id uuid, p_admin uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_items jsonb;
	v_last timestamptz;
begin
	if public.is_demo_id(p_id) then
		raise exception 'Compte de démonstration : pas de relance.' using errcode = 'P0001';
	end if;
	if not exists (
		select 1 from public.onboarding_pending_accounts() a
		where a.account_type = p_type and a.account_id = p_id
	) then
		raise exception 'Seuls les comptes en attente de validation peuvent être relancés.' using errcode = 'P0001';
	end if;

	-- Anti-doublon : une relance (manuelle ou automatique) il y a moins d'une heure
	select max(sent_at) into v_last from public.onboarding_reminder_log where account_id = p_id;
	if v_last is not null and v_last > now() - interval '1 hour' then
		raise exception 'Une relance a déjà été envoyée à % : nouvelle relance possible à partir de %.',
			to_char(v_last at time zone 'Europe/Paris', 'HH24"h"MI'),
			to_char((v_last + interval '1 hour') at time zone 'Europe/Paris', 'HH24"h"MI')
			using errcode = 'P0001';
	end if;

	v_items := public.onboarding_missing_items(p_type, p_id);
	if jsonb_array_length(v_items) = 0 then
		raise exception 'Le dossier est complet : rien à relancer.' using errcode = 'P0001';
	end if;
	return public.onboarding_send_reminder(p_type, p_id, 0::smallint, v_items, p_admin);
end;
$$;

revoke execute on function public.admin_send_onboarding_reminder(text, uuid, uuid) from public, anon, authenticated;
