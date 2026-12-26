-- =============================================================================
-- Crédits Last Minute : registre des attributions et des mouvements
--
-- Remplace le simple compteur companies.last_minute_credits, qui devient le
-- solde disponible recalculé par la base (lu par les anciennes versions de l'app).
--
-- Trois origines (credit_grants.source) :
--   monthly_premium  5 crédits par mois d'abonnement Premium (plan_limits), NON
--                    cumulables : le reste expire à la fin de la période et la
--                    période suivante repart à 5. Un seul lot par période
--                    (unicité company_id, source, period_start).
--   purchase         achat (unité ou pack) : valable 12 mois, cumulable.
--   admin_grant      offert par un admin : motif obligatoire, expiration facultative.
--
-- Solde disponible = somme des `remaining` des lots ni expirés ni retirés.
-- Consommation (publication d'une offre Last Minute) : verrou sur l'entreprise,
-- puis le lot qui expire le plus tôt — monthly_premium d'abord, sans date en dernier.
-- Chaque mouvement est journalisé dans credit_transactions.
--
-- Abonnements (company_subscriptions, écrite par le webhook Stripe du site) :
--   credit_mode = 'invoice'      Premium mensuel : crédits remis à 5 par invoice.paid ;
--   credit_mode = 'anniversary'  Premium annuel (ou mois offerts) : remis à 5 à chaque
--                                date anniversaire mensuelle par la tâche horaire.
-- Fin de Premium (rétrogradation, résiliation, impayé : subscription_status ≠ premium) :
-- les crédits mensuels restants expirent aussitôt ; achetés et offerts conservés.
--
-- Compatibilité : une écriture directe de companies.last_minute_credits par le
-- serveur est convertie en mouvement du registre ; celle d'un client est ignorée.
-- Lecture : l'entreprise voit ses lots et mouvements, les admins tout ; écriture
-- uniquement par les fonctions ci-dessous (service role, admins pour les dons).
-- Idempotente.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.credit_grants (
	id uuid primary key default gen_random_uuid(),
	company_id uuid not null references public.companies (id) on delete cascade,
	source text not null check (source in ('monthly_premium', 'purchase', 'admin_grant')),
	quantity integer not null check (quantity > 0),
	remaining integer not null check (remaining >= 0 and remaining <= quantity),
	-- null = n'expire pas (admin_grant sans date)
	expires_at timestamptz,
	-- Fin de vie du lot : expiré (date atteinte, fin de Premium, période suivante) ou retiré
	expired_at timestamptz,
	revoked_at timestamptz,
	created_at timestamptz not null default now(),
	created_by uuid,
	reason text,
	stripe_ref text,
	period_start timestamptz,
	period_end timestamptz,
	constraint credit_grants_admin_reason check (source <> 'admin_grant' or length(btrim(coalesce(reason, ''))) > 0),
	constraint credit_grants_monthly_period check (
		source <> 'monthly_premium'
		or (period_start is not null and period_end > period_start and expires_at = period_end)
	),
	constraint credit_grants_purchase_expiry check (source <> 'purchase' or expires_at is not null),
	-- Idempotence des crédits mensuels : un lot par entreprise et par période
	constraint credit_grants_period_unique unique (company_id, source, period_start)
);

-- Idempotence des achats : un lot par paiement Stripe
create unique index if not exists credit_grants_stripe_ref_unique
	on public.credit_grants (stripe_ref) where stripe_ref is not null;
create index if not exists credit_grants_available_idx
	on public.credit_grants (company_id, expires_at) where expired_at is null and revoked_at is null;

create table if not exists public.credit_transactions (
	id uuid primary key default gen_random_uuid(),
	company_id uuid not null references public.companies (id) on delete cascade,
	grant_id uuid references public.credit_grants (id) on delete set null,
	kind text not null check (kind in ('grant', 'consume', 'expire', 'revoke', 'refund', 'adjust')),
	-- Positif : attribution ; négatif : consommation, expiration, retrait
	quantity integer not null check (quantity <> 0),
	job_id uuid,
	actor_id uuid,
	reason text,
	created_at timestamptz not null default now()
);

create index if not exists credit_transactions_company_idx
	on public.credit_transactions (company_id, created_at desc);

-- Abonnement entreprise en cours (écrit par le webhook Stripe du site)
create table if not exists public.company_subscriptions (
	company_id uuid primary key references public.companies (id) on delete cascade,
	stripe_subscription_id text,
	plan text not null,
	status text not null,
	credit_mode text not null default 'invoice' check (credit_mode in ('invoice', 'anniversary')),
	-- Date de départ des mois d'abonnement (billing_cycle_anchor Stripe)
	anchor timestamptz,
	current_period_start timestamptz,
	current_period_end timestamptz,
	updated_at timestamptz not null default now()
);

alter table public.credit_grants enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.company_subscriptions enable row level security;

drop policy if exists credit_grants_read on public.credit_grants;
create policy credit_grants_read on public.credit_grants for select to authenticated
	using (company_id = auth.uid() or public.is_wesafe_admin());
drop policy if exists credit_transactions_read on public.credit_transactions;
create policy credit_transactions_read on public.credit_transactions for select to authenticated
	using (company_id = auth.uid() or public.is_wesafe_admin());
drop policy if exists company_subscriptions_read on public.company_subscriptions;
create policy company_subscriptions_read on public.company_subscriptions for select to authenticated
	using (company_id = auth.uid() or public.is_wesafe_admin());

revoke insert, update, delete, truncate on public.credit_grants from anon, authenticated;
revoke insert, update, delete, truncate on public.credit_transactions from anon, authenticated;
revoke insert, update, delete, truncate on public.company_subscriptions from anon, authenticated;
revoke all on public.credit_grants, public.credit_transactions, public.company_subscriptions from anon;
grant select on public.credit_grants, public.credit_transactions, public.company_subscriptions to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Solde et cache
-- -----------------------------------------------------------------------------
-- Lot encore utilisable
create or replace function public.credit_grant_available(g public.credit_grants)
returns boolean
language sql
stable
as $$
	select g.expired_at is null and g.revoked_at is null and g.remaining > 0
		and (g.expires_at is null or g.expires_at > now());
$$;

create or replace function public.credit_balance(p_company uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(sum(g.remaining), 0)::integer
	from public.credit_grants g
	where g.company_id = p_company and public.credit_grant_available(g);
$$;

revoke execute on function public.credit_balance(uuid) from public, anon, authenticated;

-- Recopie le solde dans companies.last_minute_credits (marqueur : pas de conversion)
create or replace function public.credit_sync_cache(p_company uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	v_balance integer := public.credit_balance(p_company);
begin
	perform set_config('wesafe.credit_sync', 'on', true);
	update public.companies set last_minute_credits = v_balance
	where id = p_company and last_minute_credits is distinct from v_balance;
	perform set_config('wesafe.credit_sync', 'off', true);
	return v_balance;
end;
$$;

revoke execute on function public.credit_sync_cache(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Attribution
-- -----------------------------------------------------------------------------
-- Attribution générique (service role). Idempotente sur stripe_ref et sur la
-- période des crédits mensuels : renvoie le lot existant sans rien ajouter.
create or replace function public.credit_grant(
	p_company uuid,
	p_source text,
	p_quantity integer,
	p_expires_at timestamptz default null,
	p_reason text default null,
	p_created_by uuid default null,
	p_stripe_ref text default null,
	p_period_start timestamptz default null,
	p_period_end timestamptz default null,
	p_notify boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_id uuid;
	v_label text;
begin
	if p_quantity is null or p_quantity < 1 then
		raise exception 'Nombre de crédits invalide.' using errcode = '22023';
	end if;
	if p_expires_at is not null and p_expires_at <= now() and p_source <> 'monthly_premium' then
		raise exception 'La date d''expiration doit être dans le futur.' using errcode = '22023';
	end if;

	insert into public.credit_grants
		(company_id, source, quantity, remaining, expires_at, reason, created_by, stripe_ref, period_start, period_end)
	values (
		p_company, p_source, p_quantity, p_quantity,
		case when p_source = 'monthly_premium' then p_period_end else p_expires_at end,
		nullif(btrim(coalesce(p_reason, '')), ''), p_created_by, p_stripe_ref, p_period_start, p_period_end
	)
	on conflict do nothing
	returning id into v_id;

	if v_id is null then
		-- Déjà attribué (événement Stripe rejoué, tâche relancée)
		select id into v_id from public.credit_grants
		where (p_stripe_ref is not null and stripe_ref = p_stripe_ref)
			or (company_id = p_company and source = p_source and period_start = p_period_start);
		return v_id;
	end if;

	insert into public.credit_transactions (company_id, grant_id, kind, quantity, actor_id, reason)
	values (p_company, v_id, 'grant', p_quantity, p_created_by, nullif(btrim(coalesce(p_reason, '')), ''));

	perform public.credit_sync_cache(p_company);

	if p_source = 'admin_grant' and p_notify then
		v_label := p_quantity || ' crédit' || case when p_quantity > 1 then 's' else '' end || ' Last Minute';
		insert into public.notifications (recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata)
		values (
			p_company, p_created_by, 'credits_gifted',
			'WeSafe vous offre ' || v_label,
			'Ils sont disponibles pour publier vos annonces urgentes'
				|| case when p_expires_at is null then '.'
					else ', jusqu''au ' || to_char(p_expires_at at time zone 'Europe/Paris', 'DD/MM/YYYY') || '.' end,
			'company', p_company,
			jsonb_build_object('go', 'credits', 'grant_id', v_id, 'quantity', p_quantity)
		);
	end if;

	return v_id;
end;
$$;

revoke execute on function public.credit_grant(uuid, text, integer, timestamptz, text, uuid, text, timestamptz, timestamptz, boolean)
	from public, anon, authenticated;

-- Achat (webhook Stripe) : valable 12 mois, une seule fois par paiement
create or replace function public.credit_grant_purchase(p_company uuid, p_quantity integer, p_stripe_ref text)
returns uuid
language sql
security definer
set search_path = public
as $$
	select public.credit_grant(
		p_company, 'purchase', p_quantity, now() + interval '12 months',
		'Achat de ' || p_quantity || ' crédit' || case when p_quantity > 1 then 's' else '' end,
		null, p_stripe_ref, null, null, false
	);
$$;

revoke execute on function public.credit_grant_purchase(uuid, integer, text) from public, anon, authenticated;

-- Don d'un admin (droit « Gestes commerciaux » / Modifier) : 1 à 100 crédits,
-- motif obligatoire, expiration facultative ; l'entreprise est notifiée.
create or replace function public.admin_grant_last_minute_credits(
	p_company uuid,
	p_quantity integer,
	p_reason text,
	p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
	if not public.admin_can('gifts', 'update') then
		raise exception 'Action réservée aux administrateurs.' using errcode = '42501';
	end if;
	if p_quantity is null or p_quantity < 1 or p_quantity > 100 then
		raise exception 'Nombre de crédits invalide (1 à 100).' using errcode = '22023';
	end if;
	if length(btrim(coalesce(p_reason, ''))) = 0 then
		raise exception 'Le motif est obligatoire.' using errcode = '22023';
	end if;
	if not exists (select 1 from public.companies where id = p_company) then
		raise exception 'Entreprise introuvable.' using errcode = '22023';
	end if;
	return public.credit_grant(p_company, 'admin_grant', p_quantity, p_expires_at, p_reason, auth.uid());
end;
$$;

revoke execute on function public.admin_grant_last_minute_credits(uuid, integer, text, timestamptz) from public, anon;
grant execute on function public.admin_grant_last_minute_credits(uuid, integer, text, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Retraits et expirations
-- -----------------------------------------------------------------------------
-- Met fin à un lot (reste perdu) et journalise
create or replace function public.credit_close_grant(p_grant uuid, p_kind text, p_actor uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g public.credit_grants;
begin
	select * into g from public.credit_grants where id = p_grant for update;
	if not found or g.expired_at is not null or g.revoked_at is not null then
		return 0;
	end if;
	update public.credit_grants
	set remaining = 0,
		expired_at = case when p_kind = 'expire' then now() else expired_at end,
		revoked_at = case when p_kind in ('revoke', 'refund') then now() else revoked_at end
	where id = p_grant;
	if g.remaining > 0 then
		insert into public.credit_transactions (company_id, grant_id, kind, quantity, actor_id, reason)
		values (g.company_id, g.id, p_kind, -g.remaining, p_actor, p_reason);
	end if;
	return g.remaining;
end;
$$;

revoke execute on function public.credit_close_grant(uuid, text, uuid, text) from public, anon, authenticated;

-- Retrait d'un crédit offert non utilisé (admin, motif obligatoire).
-- p_quantity null = tout le reste du lot.
create or replace function public.admin_revoke_credit_grant(p_grant uuid, p_reason text, p_quantity integer default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g public.credit_grants;
	v_take integer;
begin
	if not public.admin_can('gifts', 'update') then
		raise exception 'Action réservée aux administrateurs.' using errcode = '42501';
	end if;
	if length(btrim(coalesce(p_reason, ''))) = 0 then
		raise exception 'Le motif est obligatoire.' using errcode = '22023';
	end if;

	select * into g from public.credit_grants where id = p_grant for update;
	if not found or g.source <> 'admin_grant' then
		raise exception 'Seuls les crédits offerts peuvent être retirés.' using errcode = '22023';
	end if;
	if not public.credit_grant_available(g) then
		raise exception 'Ces crédits ont déjà été utilisés ou ont expiré.' using errcode = '22023';
	end if;

	v_take := least(coalesce(p_quantity, g.remaining), g.remaining);
	if v_take < 1 then
		raise exception 'Nombre de crédits invalide.' using errcode = '22023';
	end if;

	if v_take = g.remaining then
		perform public.credit_close_grant(g.id, 'revoke', auth.uid(), btrim(p_reason));
	else
		update public.credit_grants set remaining = remaining - v_take where id = g.id;
		insert into public.credit_transactions (company_id, grant_id, kind, quantity, actor_id, reason)
		values (g.company_id, g.id, 'revoke', -v_take, auth.uid(), btrim(p_reason));
	end if;

	perform public.credit_sync_cache(g.company_id);
	return v_take;
end;
$$;

revoke execute on function public.admin_revoke_credit_grant(uuid, text, integer) from public, anon;
grant execute on function public.admin_revoke_credit_grant(uuid, text, integer) to authenticated;

-- Achat remboursé en totalité (webhook charge.refunded) : le reste du lot est retiré
-- (les crédits déjà utilisés ne sont pas repris)
create or replace function public.credit_refund_purchase(p_stripe_ref text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g public.credit_grants;
	v_taken integer;
begin
	select * into g from public.credit_grants where stripe_ref = p_stripe_ref and source = 'purchase';
	if not found then
		return 0;
	end if;
	v_taken := public.credit_close_grant(g.id, 'refund', null, 'Achat remboursé');
	perform public.credit_sync_cache(g.company_id);
	return v_taken;
end;
$$;

revoke execute on function public.credit_refund_purchase(text) from public, anon, authenticated;

-- Crédits mensuels restants d'une entreprise : expirés tout de suite
-- (fin de Premium, ou passage à la période suivante si p_before est donné)
create or replace function public.credit_expire_monthly(p_company uuid, p_reason text, p_before timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g record;
	v_total integer := 0;
begin
	for g in
		select id from public.credit_grants
		where company_id = p_company and source = 'monthly_premium'
			and expired_at is null and revoked_at is null
			and (p_before is null or period_start < p_before)
		order by period_start
	loop
		v_total := v_total + public.credit_close_grant(g.id, 'expire', null, p_reason);
	end loop;
	perform public.credit_sync_cache(p_company);
	return v_total;
end;
$$;

revoke execute on function public.credit_expire_monthly(uuid, text, timestamptz) from public, anon, authenticated;

-- Lots arrivés à échéance (tâche horaire)
create or replace function public.credit_expire_due()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g record;
	v_total integer := 0;
	v_companies uuid[] := '{}';
	v_company uuid;
begin
	for g in
		select id, company_id from public.credit_grants
		where expired_at is null and revoked_at is null and expires_at is not null and expires_at <= now()
		order by expires_at
	loop
		v_total := v_total + public.credit_close_grant(g.id, 'expire', null, 'Crédits expirés');
		v_companies := array_append(v_companies, g.company_id);
	end loop;
	foreach v_company in array coalesce((select array_agg(distinct c) from unnest(v_companies) c), '{}') loop
		perform public.credit_sync_cache(v_company);
	end loop;
	return v_total;
end;
$$;

revoke execute on function public.credit_expire_due() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Crédits mensuels Premium
-- -----------------------------------------------------------------------------
-- Mois d'abonnement contenant p_at, comptés depuis la date de départ (même règle
-- que Stripe : jour du mois conservé, ramené au dernier jour des mois plus courts)
create or replace function public.premium_month_period(p_anchor timestamptz, p_at timestamptz default now())
returns table (period_start timestamptz, period_end timestamptz)
language plpgsql
stable
set timezone = 'UTC'
as $$
declare
	n integer;
begin
	if p_anchor is null or p_at < p_anchor then
		return;
	end if;
	n := (extract(year from age(p_at, p_anchor)) * 12 + extract(month from age(p_at, p_anchor)))::integer;
	-- age() peut compter un mois de trop autour des fins de mois
	while p_anchor + make_interval(months => n) > p_at loop
		n := n - 1;
	end loop;
	while p_anchor + make_interval(months => n + 1) <= p_at loop
		n := n + 1;
	end loop;
	period_start := p_anchor + make_interval(months => n);
	period_end := p_anchor + make_interval(months => n + 1);
	return next;
end;
$$;

-- Remet les crédits mensuels à 5 pour une période : les restes des périodes
-- précédentes expirent, puis un lot de 5 est créé. Idempotente ; un événement
-- d'une période plus ancienne que la dernière attribuée est ignoré.
create or replace function public.credit_grant_monthly_premium(
	p_company uuid,
	p_period_start timestamptz,
	p_period_end timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_quantity integer;
	v_existing uuid;
begin
	if p_period_end is null or p_period_start is null or p_period_end <= p_period_start or p_period_end <= now() then
		return null;
	end if;

	-- Une attribution à la fois par entreprise
	perform 1 from public.companies where id = p_company for update;

	select id into v_existing from public.credit_grants
	where company_id = p_company and source = 'monthly_premium' and period_start = p_period_start;
	if v_existing is not null then
		return v_existing;
	end if;
	if exists (
		select 1 from public.credit_grants
		where company_id = p_company and source = 'monthly_premium' and period_start > p_period_start
	) then
		return null;
	end if;

	select monthly_last_minute_credits into v_quantity from public.plan_limits where plan_key = 'premium';
	if coalesce(v_quantity, 0) < 1 then
		return null;
	end if;

	perform public.credit_expire_monthly(p_company, 'Crédits Premium non reportables', p_period_start);
	return public.credit_grant(
		p_company, 'monthly_premium', v_quantity, null, 'Crédits Premium du mois', null, null,
		p_period_start, p_period_end, false
	);
end;
$$;

revoke execute on function public.credit_grant_monthly_premium(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Tâche horaire : échéances, fin de Premium, mois anniversaires des abonnements
-- annuels (et des mois offerts)
create or replace function public.credit_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
	v_expired integer;
	v_ended integer := 0;
	v_granted integer := 0;
	r record;
	p record;
begin
	v_expired := public.credit_expire_due();

	-- Filet de sécurité : crédits mensuels d'une entreprise qui n'est plus Premium
	for r in
		select distinct g.company_id from public.credit_grants g
		join public.companies c on c.id = g.company_id
		where g.source = 'monthly_premium' and g.expired_at is null and g.revoked_at is null
			and coalesce(c.subscription_status, 'standard') <> 'premium'
	loop
		v_ended := v_ended + public.credit_expire_monthly(r.company_id, 'Fin de la formule Premium');
	end loop;

	for r in
		select s.company_id, s.anchor, s.current_period_end
		from public.company_subscriptions s
		join public.companies c on c.id = s.company_id
		where s.credit_mode = 'anniversary' and s.plan = 'premium' and s.status in ('active', 'trialing')
			and s.anchor is not null and c.subscription_status = 'premium'
			and (s.current_period_end is null or s.current_period_end > now())
	loop
		select * into p from public.premium_month_period(r.anchor, now());
		if p.period_start is not null
			and public.credit_grant_monthly_premium(r.company_id, p.period_start, p.period_end) is not null then
			v_granted := v_granted + 1;
		end if;
	end loop;

	return jsonb_build_object('expired', v_expired, 'premium_ended', v_ended, 'anniversary_checked', v_granted);
end;
$$;

revoke execute on function public.credit_maintenance() from public, anon, authenticated;

-- Fin de Premium : crédits mensuels restants expirés immédiatement
create or replace function public.companies_premium_credits_end()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if old.subscription_status = 'premium' and coalesce(new.subscription_status, 'standard') <> 'premium' then
		perform public.credit_expire_monthly(new.id, 'Fin de la formule Premium');
	end if;
	return null;
end;
$$;

drop trigger if exists premium_credits_end on public.companies;
create trigger premium_credits_end after update of subscription_status on public.companies
	for each row execute function public.companies_premium_credits_end();

-- -----------------------------------------------------------------------------
-- 6. Consommation (publication d'une offre Last Minute)
-- -----------------------------------------------------------------------------
create or replace function public.credit_consume(p_company uuid, p_job uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_grant uuid;
begin
	-- Une consommation à la fois par entreprise : un crédit n'est jamais dépensé deux fois
	perform 1 from public.companies where id = p_company for update;

	select g.id into v_grant
	from public.credit_grants g
	where g.company_id = p_company and public.credit_grant_available(g)
	order by (g.source = 'monthly_premium') desc, g.expires_at asc nulls last, g.created_at asc
	limit 1
	for update;

	if v_grant is null then
		raise exception 'Aucun crédit Last Minute disponible. Achetez des crédits sur le site WeSafe pour publier une offre Last Minute.'
			using errcode = 'P0001';
	end if;

	update public.credit_grants set remaining = remaining - 1 where id = v_grant;
	insert into public.credit_transactions (company_id, grant_id, kind, quantity, job_id, reason)
	values (p_company, v_grant, 'consume', -1, p_job, 'Offre Last Minute « ' || coalesce(p_title, '') || ' »');
	perform public.credit_sync_cache(p_company);
	return v_grant;
end;
$$;

revoke execute on function public.credit_consume(uuid, uuid, text) from public, anon, authenticated;

-- Débit appelé par le trigger des offres (migration 20270115090000) : passe par le registre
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
begin
	if pg_trigger_depth() = 0 then
		raise exception 'Appel réservé aux offres.' using errcode = '42501';
	end if;

	perform public.credit_consume(p_company, p_job, p_title);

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

-- -----------------------------------------------------------------------------
-- 7. Reprise des soldes existants (aucune donnée supprimée)
-- -----------------------------------------------------------------------------
insert into public.credit_grants (company_id, source, quantity, remaining, reason)
select c.id, 'admin_grant', c.last_minute_credits, c.last_minute_credits,
	'Solde repris lors du passage au registre des crédits'
from public.companies c
where coalesce(c.last_minute_credits, 0) > 0
	and not exists (select 1 from public.credit_grants g where g.company_id = c.id);

insert into public.credit_transactions (company_id, grant_id, kind, quantity, reason)
select g.company_id, g.id, 'grant', g.quantity, g.reason
from public.credit_grants g
where g.reason = 'Solde repris lors du passage au registre des crédits'
	and not exists (select 1 from public.credit_transactions t where t.grant_id = g.id);

-- -----------------------------------------------------------------------------
-- 8. companies.last_minute_credits = solde (compatibilité)
-- -----------------------------------------------------------------------------
-- Client : valeur figée (les anciennes versions de l'app la réécrivent après le débit).
-- Serveur : laissé passer ici, converti en mouvement par le trigger suivant.
create or replace function public.companies_credits_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if current_setting('wesafe.credit_sync', true) = 'on' or public.training_is_privileged() then
		return new;
	end if;
	if tg_op = 'INSERT' then
		new.last_minute_credits := 0;
	else
		new.last_minute_credits := old.last_minute_credits;
	end if;
	return new;
end;
$$;

drop trigger if exists credits_guard on public.companies;
create trigger credits_guard before insert or update on public.companies
	for each row execute function public.companies_credits_guard();

-- Écriture directe par le serveur (ancien code, comptes de démo) : écart converti
-- en attribution (hausse) ou en retrait (baisse), puis solde recalculé.
create or replace function public.companies_credits_to_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_delta integer;
	v_left integer;
	g record;
	v_take integer;
begin
	if current_setting('wesafe.credit_sync', true) = 'on' then
		return null;
	end if;
	v_delta := coalesce(new.last_minute_credits, 0)
		- case when tg_op = 'INSERT' then 0 else coalesce(old.last_minute_credits, 0) end;
	if v_delta = 0 then
		return null;
	end if;

	if v_delta > 0 then
		perform public.credit_grant(new.id, 'admin_grant', v_delta, null, 'Ajustement du solde (serveur)', null, null, null, null, false);
	else
		v_left := -v_delta;
		for g in
			select id, remaining from public.credit_grants gr
			where gr.company_id = new.id and public.credit_grant_available(gr)
			order by (gr.source = 'monthly_premium') desc, gr.expires_at asc nulls last, gr.created_at asc
			for update
		loop
			exit when v_left = 0;
			v_take := least(g.remaining, v_left);
			update public.credit_grants set remaining = remaining - v_take where id = g.id;
			insert into public.credit_transactions (company_id, grant_id, kind, quantity, reason)
			values (new.id, g.id, 'adjust', -v_take, 'Ajustement du solde (serveur)');
			v_left := v_left - v_take;
		end loop;
	end if;
	perform public.credit_sync_cache(new.id);
	return null;
end;
$$;

drop trigger if exists credits_to_ledger on public.companies;
create trigger credits_to_ledger after insert or update of last_minute_credits on public.companies
	for each row execute function public.companies_credits_to_ledger();

-- -----------------------------------------------------------------------------
-- 9. Tâche horaire
-- -----------------------------------------------------------------------------
do $$
begin
	if exists (select 1 from pg_extension where extname = 'pg_cron') then
		perform cron.unschedule(jobid) from cron.job where jobname = 'credit-maintenance';
		perform cron.schedule('credit-maintenance', '7 * * * *', 'select public.credit_maintenance()');
	end if;
end;
$$;

commit;
