-- Offres Last Minute : règles appliquées en base.
--
-- 1. Visibilité : champ calculé jobs.is_listed (filtre PostgREST
--    « is_listed=is.true », supabase-js .is("is_listed", true)). Une offre
--    classique est toujours listée ; une Last Minute l'est pendant 7 jours
--    après sa création, et jusqu'au jour de sa date de début (heure de Paris).
--    Utilisé par toutes les listes publiques (onglet Last Minute, accueil,
--    recherche, fiche entreprise, site). La fiche d'une offre reste ouverte
--    par lien direct.
--
-- 2. Crédit : une offre Last Minute publiée par l'entreprise consomme 1 crédit
--    (companies.last_minute_credits), débité ici une seule fois par offre
--    (jobs.last_minute_charged), avec la ligne de journal dans transactions.
--    Sans crédit : refus (P0001). Le serveur (webhook Stripe « Last Minute à
--    l'unité », gestes commerciaux) et les admins ne consomment pas de crédit.
--    L'entreprise ne peut plus augmenter ses crédits elle-même.
--    Compatibilité des anciennes versions de l'app, qui débitaient elles-mêmes :
--    leur mise à jour des crédits (même valeur que le débit fait ici) ne change
--    rien, et leur ligne de journal en double est ignorée.
-- Idempotent.

begin;

-- -----------------------------------------------------------------------------
-- 1. Visibilité
-- -----------------------------------------------------------------------------
create or replace function public.is_listed(j public.jobs)
returns boolean
language sql
stable
set search_path = public
as $$
	select not coalesce(j."isLastMinute", false)
		or (
			j.created_at >= now() - interval '7 days'
			and (
				j.start_date is null
				or j.start_date >= (now() at time zone 'Europe/Paris')::date
			)
		);
$$;

grant execute on function public.is_listed(public.jobs) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Crédit Last Minute
-- -----------------------------------------------------------------------------
alter table public.jobs
	add column if not exists last_minute_charged boolean not null default false;

-- Offres Last Minute existantes : déjà payées (crédit, achat à l'unité ou offert)
update public.jobs
set last_minute_charged = true
where "isLastMinute" and not last_minute_charged;

-- Débit d'un crédit (appelée uniquement par le trigger des offres)
create or replace function public.job_charge_last_minute_credit(
	p_company uuid,
	p_job uuid,
	p_title text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	v_left integer;
begin
	if pg_trigger_depth() = 0 then
		raise exception 'Appel réservé aux offres.' using errcode = '42501';
	end if;

	update public.companies
	set last_minute_credits = last_minute_credits - 1
	where id = p_company and coalesce(last_minute_credits, 0) > 0
	returning last_minute_credits into v_left;

	if not found then
		raise exception 'Aucun crédit Last Minute disponible. Achetez des crédits sur le site WeSafe pour publier une offre Last Minute.'
			using errcode = 'P0001';
	end if;

	insert into public.transactions
		(company_id, amount, currency, transaction_type, credits_added, credits_deducted,
		 description, event_type)
	values
		(p_company, 0, 'TOKEN', 'credit_usage', 0, 1,
		 'Déduction d''1 crédit Last Minute pour l''annonce "' || coalesce(p_title, '') || '"',
		 'last_minute_credit_used');
end;
$$;

revoke execute on function public.job_charge_last_minute_credit(uuid, uuid, text) from public, anon;
grant execute on function public.job_charge_last_minute_credit(uuid, uuid, text) to authenticated;

create or replace function public.jobs_last_minute_credit()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	-- Serveur ou admin : Last Minute payé autrement (Stripe à l'unité, offert)
	if public.training_is_privileged() then
		if coalesce(new."isLastMinute", false) then
			new.last_minute_charged := true;
		end if;
		return new;
	end if;

	-- Champ non modifiable par l'entreprise
	if tg_op = 'INSERT' then
		new.last_minute_charged := false;
	else
		new.last_minute_charged := old.last_minute_charged;
	end if;

	-- Débit à la première publication en Last Minute (pas pour un brouillon)
	if coalesce(new."isLastMinute", false)
		and new.status = 'published'
		and not new.last_minute_charged then
		perform public.job_charge_last_minute_credit(new.company_id, new.id, new.title);
		new.last_minute_charged := true;
	end if;
	return new;
end;
$$;

drop trigger if exists last_minute_credit on public.jobs;
create trigger last_minute_credit before insert or update on public.jobs
	for each row execute function public.jobs_last_minute_credit();

-- L'entreprise ne peut pas s'ajouter de crédits (achat ou don côté serveur)
create or replace function public.companies_credits_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.last_minute_credits := 0;
	elsif new.last_minute_credits > old.last_minute_credits then
		-- Silencieux : les anciennes versions de l'app réécrivent la valeur
		new.last_minute_credits := old.last_minute_credits;
	end if;
	return new;
end;
$$;

drop trigger if exists credits_guard on public.companies;
create trigger credits_guard before insert or update on public.companies
	for each row execute function public.companies_credits_guard();

-- Journal en double des anciennes versions de l'app (le débit est journalisé
-- ci-dessus) : ignoré
create or replace function public.transactions_skip_client_credit_usage()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if not public.training_is_privileged()
		and new.event_type = 'last_minute_credit_used' then
		return null;
	end if;
	return new;
end;
$$;

drop trigger if exists skip_client_credit_usage on public.transactions;
create trigger skip_client_credit_usage before insert on public.transactions
	for each row execute function public.transactions_skip_client_credit_usage();

commit;
