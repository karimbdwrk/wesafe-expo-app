-- =============================================================================
-- Newsletter : inscription depuis les Paramètres de l'app et les Réglages du site
-- =============================================================================
-- newsletter_subscribers n'est lisible que par les admins : un utilisateur ne
-- peut ni voir ni retirer sa propre adresse. Deux RPC, sur l'adresse du compte
-- connecté (auth.users, jamais une adresse envoyée par le client) :
--   • my_newsletter_subscription()          → true / false (null : compte de démo) ;
--   • set_newsletter_subscription(boolean)  → s'inscrit ou se désinscrit,
--     renvoie le nouvel état.
-- La synchronisation Resend suit par le trigger newsletter_subscribers_sync_resend
-- (migration 20270121090000). Profil enregistré (« role ») déduit du compte,
-- valeurs de newsletter_subscribers_role_check. Comptes de démo refusés : aucune
-- adresse de démo ne part vers Resend. Idempotente.
-- =============================================================================

create or replace function public.my_newsletter_subscription()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
	v_email text;
begin
	if auth.uid() is null then
		raise exception 'Connexion requise';
	end if;
	if public.is_demo_id(auth.uid()) then
		return null;
	end if;
	select lower(email) into v_email from auth.users where id = auth.uid();
	if v_email is null then
		return false;
	end if;
	return exists (select 1 from public.newsletter_subscribers where lower(email) = v_email);
end;
$$;

create or replace function public.set_newsletter_subscription(p_subscribed boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
	v_uid uuid := auth.uid();
	v_email text;
	v_role text;
begin
	if v_uid is null then
		raise exception 'Connexion requise';
	end if;
	if public.is_demo_id(v_uid) then
		raise exception 'Newsletter indisponible pour les comptes de démonstration';
	end if;
	select lower(email) into v_email from auth.users where id = v_uid;
	if v_email is null then
		raise exception 'Adresse e-mail du compte introuvable';
	end if;

	if not coalesce(p_subscribed, false) then
		delete from public.newsletter_subscribers where lower(email) = v_email;
		return false;
	end if;

	v_role := case
		when exists (select 1 from public.training_centers where id = v_uid) then 'center'
		when exists (select 1 from public.companies where id = v_uid) then 'company'
		when exists (select 1 from public.trainers where id = v_uid) then 'trainer'
		when exists (select 1 from public.profiles where id = v_uid and is_beginner) then 'debutant'
		when exists (select 1 from public.profiles where id = v_uid) then 'candidat'
		else 'other'
	end;

	-- Déjà inscrit (formulaire du site, autre appareil) : rien à changer
	insert into public.newsletter_subscribers (email, role)
	select v_email, v_role
	where not exists (select 1 from public.newsletter_subscribers where lower(email) = v_email)
	on conflict (email) do nothing;
	return true;
end;
$$;

revoke execute on function public.my_newsletter_subscription() from public, anon;
revoke execute on function public.set_newsletter_subscription(boolean) from public, anon;
grant execute on function public.my_newsletter_subscription() to authenticated;
grant execute on function public.set_newsletter_subscription(boolean) to authenticated;
