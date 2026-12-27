-- =============================================================================
-- Crédits Last Minute : un jeton unique par crédit
--
-- Chaque crédit devient une ligne de credit_tokens (identifiant uuid + code
-- lisible « LM-7K3F-92QD »), rattachée au lot d'origine (credit_grants : achat,
-- Premium du mois, don d'un admin). Les jetons font foi :
--   solde = jetons « available » non échus ;
--   credit_grants.remaining = nombre de jetons disponibles du lot (tenu par trigger).
--
-- Cycle de vie d'un jeton (status) :
--   available  utilisable
--   used       dépensé pour une offre Last Minute (job_id, used_at)
--   expired    échu (date atteinte, fin de Premium, période suivante)
--   revoked    retiré par un admin
--   refunded   achat remboursé
--   adjusted   retiré par une écriture directe du solde côté serveur
--
-- Ordre d'utilisation : le jeton qui expire le plus tôt part en premier
-- (Premium du mois compris), puis les jetons sans date ; à échéance égale, le
-- plus ancien. Remplace l'ordre « Premium du mois d'abord » de 20270205090000.
--
-- Reprise : les jetons des lots existants sont créés d'après l'historique
-- (utilisés, expirés, retirés…) et le reste de chaque lot. Aucune donnée supprimée.
-- Lecture : l'entreprise voit ses jetons, les admins tout ; aucune écriture client.
-- Idempotente.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Table des jetons
-- -----------------------------------------------------------------------------
-- Code lisible : « LM- » + 8 caractères sans ambiguïté (ni 0/O, ni 1/I)
create or replace function public.credit_token_code()
returns text
language plpgsql
volatile
as $$
declare
	alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	code text := 'LM-';
	i integer;
begin
	for i in 1..8 loop
		code := code || substr(alphabet, 1 + floor(random() * 32)::integer, 1);
		if i = 4 then
			code := code || '-';
		end if;
	end loop;
	return code;
end;
$$;

create table if not exists public.credit_tokens (
	id uuid primary key default gen_random_uuid(),
	code text not null unique default public.credit_token_code(),
	company_id uuid not null references public.companies (id) on delete cascade,
	grant_id uuid not null references public.credit_grants (id) on delete cascade,
	source text not null check (source in ('monthly_premium', 'purchase', 'admin_grant')),
	-- null = n'expire pas
	expires_at timestamptz,
	status text not null default 'available'
		check (status in ('available', 'used', 'expired', 'revoked', 'refunded', 'adjusted')),
	created_at timestamptz not null default now(),
	used_at timestamptz,
	job_id uuid,
	closed_at timestamptz,
	closed_reason text,
	constraint credit_tokens_used check (status <> 'used' or used_at is not null)
);

create index if not exists credit_tokens_available_idx
	on public.credit_tokens (company_id, expires_at, created_at) where status = 'available';
create index if not exists credit_tokens_grant_idx on public.credit_tokens (grant_id, status);
create index if not exists credit_tokens_company_idx on public.credit_tokens (company_id, created_at desc);

alter table public.credit_transactions
	add column if not exists token_id uuid references public.credit_tokens (id) on delete set null;

alter table public.credit_tokens enable row level security;
drop policy if exists credit_tokens_read on public.credit_tokens;
create policy credit_tokens_read on public.credit_tokens for select to authenticated
	using (company_id = auth.uid() or public.is_wesafe_admin());
revoke all on public.credit_tokens from anon;
revoke insert, update, delete, truncate on public.credit_tokens from authenticated;
grant select on public.credit_tokens to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Reprise des lots existants
-- -----------------------------------------------------------------------------
-- Un jeton par crédit sorti d'après l'historique (consommé, expiré, retiré…)
insert into public.credit_tokens
	(company_id, grant_id, source, expires_at, status, created_at, used_at, job_id, closed_at, closed_reason)
select g.company_id, g.id, g.source, g.expires_at,
	case t.kind
		when 'consume' then 'used'
		when 'expire' then 'expired'
		when 'revoke' then 'revoked'
		when 'refund' then 'refunded'
		else 'adjusted'
	end,
	g.created_at,
	case when t.kind = 'consume' then t.created_at end,
	case when t.kind = 'consume' then t.job_id end,
	case when t.kind <> 'consume' then t.created_at end,
	case when t.kind <> 'consume' then t.reason end
from public.credit_grants g
join public.credit_transactions t on t.grant_id = g.id and t.quantity < 0
cross join lateral generate_series(1, -t.quantity)
where not exists (select 1 from public.credit_tokens x where x.grant_id = g.id);

-- Jetons encore disponibles : le reste des lots ouverts
insert into public.credit_tokens (company_id, grant_id, source, expires_at, status, created_at)
select g.company_id, g.id, g.source, g.expires_at, 'available', g.created_at
from public.credit_grants g
cross join lateral generate_series(1, g.remaining)
where g.remaining > 0 and g.expired_at is null and g.revoked_at is null
	and not exists (select 1 from public.credit_tokens x where x.grant_id = g.id and x.status = 'available');

-- Consommations passées : rattachées à leur jeton
update public.credit_transactions t
set token_id = k.id
from (
	select tk.id, tk.grant_id, tk.used_at, tk.job_id,
		row_number() over (partition by tk.grant_id, tk.used_at, tk.job_id order by tk.id) n
	from public.credit_tokens tk where tk.status = 'used'
) k
where t.token_id is null and t.kind = 'consume' and t.grant_id = k.grant_id
	and t.created_at = k.used_at and t.job_id is not distinct from k.job_id and k.n = 1;

-- -----------------------------------------------------------------------------
-- 3. Le lot suit ses jetons
-- -----------------------------------------------------------------------------
create or replace function public.credit_tokens_refresh_grant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	update public.credit_grants g
	set remaining = (
		select count(*) from public.credit_tokens t where t.grant_id = g.id and t.status = 'available'
	)
	where g.id = new.grant_id;
	return null;
end;
$$;

drop trigger if exists credit_tokens_refresh_grant on public.credit_tokens;
create trigger credit_tokens_refresh_grant after insert or update of status on public.credit_tokens
	for each row execute function public.credit_tokens_refresh_grant();

-- -----------------------------------------------------------------------------
-- 4. Solde = jetons disponibles non échus
-- -----------------------------------------------------------------------------
create or replace function public.credit_balance(p_company uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
	select count(*)::integer
	from public.credit_tokens t
	where t.company_id = p_company and t.status = 'available'
		and (t.expires_at is null or t.expires_at > now());
$$;

revoke execute on function public.credit_balance(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Attribution : un jeton par crédit
-- -----------------------------------------------------------------------------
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
	v_expires timestamptz := case when p_source = 'monthly_premium' then p_period_end else p_expires_at end;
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
		p_company, p_source, p_quantity, p_quantity, v_expires,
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

	insert into public.credit_tokens (company_id, grant_id, source, expires_at)
	select p_company, v_id, p_source, v_expires from generate_series(1, p_quantity);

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

-- -----------------------------------------------------------------------------
-- 6. Fin d'un lot : ses jetons disponibles sont fermés
-- -----------------------------------------------------------------------------
create or replace function public.credit_close_grant(p_grant uuid, p_kind text, p_actor uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g public.credit_grants;
	v_left integer;
begin
	select * into g from public.credit_grants where id = p_grant for update;
	if not found or g.expired_at is not null or g.revoked_at is not null then
		return 0;
	end if;

	update public.credit_tokens
	set status = case p_kind when 'expire' then 'expired' when 'refund' then 'refunded' else 'revoked' end,
		closed_at = now(),
		closed_reason = p_reason
	where grant_id = p_grant and status = 'available';
	get diagnostics v_left = row_count;

	update public.credit_grants
	set remaining = 0,
		expired_at = case when p_kind = 'expire' then now() else expired_at end,
		revoked_at = case when p_kind in ('revoke', 'refund') then now() else revoked_at end
	where id = p_grant;

	if v_left > 0 then
		insert into public.credit_transactions (company_id, grant_id, kind, quantity, actor_id, reason)
		values (g.company_id, g.id, p_kind, -v_left, p_actor, p_reason);
	end if;
	return v_left;
end;
$$;

revoke execute on function public.credit_close_grant(uuid, text, uuid, text) from public, anon, authenticated;

-- Retrait de crédits offerts non utilisés (admin, motif obligatoire) : les jetons
-- les plus récents du lot. p_quantity null = tout le reste du lot.
create or replace function public.admin_revoke_credit_grant(p_grant uuid, p_reason text, p_quantity integer default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
	g public.credit_grants;
	v_avail integer;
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
	select count(*) into v_avail from public.credit_tokens
	where grant_id = g.id and status = 'available' and (expires_at is null or expires_at > now());
	if g.expired_at is not null or g.revoked_at is not null or v_avail = 0 then
		raise exception 'Ces crédits ont déjà été utilisés ou ont expiré.' using errcode = '22023';
	end if;

	v_take := least(coalesce(p_quantity, v_avail), v_avail);
	if v_take < 1 then
		raise exception 'Nombre de crédits invalide.' using errcode = '22023';
	end if;

	if v_take = v_avail then
		perform public.credit_close_grant(g.id, 'revoke', auth.uid(), btrim(p_reason));
	else
		update public.credit_tokens
		set status = 'revoked', closed_at = now(), closed_reason = btrim(p_reason)
		where id in (
			select id from public.credit_tokens
			where grant_id = g.id and status = 'available'
			order by created_at desc, id desc
			limit v_take
			for update
		);
		insert into public.credit_transactions (company_id, grant_id, kind, quantity, actor_id, reason)
		values (g.company_id, g.id, 'revoke', -v_take, auth.uid(), btrim(p_reason));
	end if;

	perform public.credit_sync_cache(g.company_id);
	return v_take;
end;
$$;

revoke execute on function public.admin_revoke_credit_grant(uuid, text, integer) from public, anon;
grant execute on function public.admin_revoke_credit_grant(uuid, text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Consommation : le jeton qui expire le plus tôt
-- -----------------------------------------------------------------------------
create or replace function public.credit_consume(p_company uuid, p_job uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
	v_token public.credit_tokens;
begin
	-- Une consommation à la fois par entreprise : un jeton n'est jamais dépensé deux fois
	perform 1 from public.companies where id = p_company for update;

	select * into v_token
	from public.credit_tokens t
	where t.company_id = p_company and t.status = 'available'
		and (t.expires_at is null or t.expires_at > now())
	order by t.expires_at asc nulls last, t.created_at asc, t.id asc
	limit 1
	for update;

	if not found then
		raise exception 'Aucun crédit Last Minute disponible. Achetez des crédits sur le site WeSafe pour publier une offre Last Minute.'
			using errcode = 'P0001';
	end if;

	update public.credit_tokens set status = 'used', used_at = now(), job_id = p_job where id = v_token.id;
	insert into public.credit_transactions (company_id, grant_id, token_id, kind, quantity, job_id, reason)
	values (p_company, v_token.grant_id, v_token.id, 'consume', -1, p_job,
		'Offre Last Minute « ' || coalesce(p_title, '') || ' »');
	perform public.credit_sync_cache(p_company);
	return v_token.id;
end;
$$;

revoke execute on function public.credit_consume(uuid, uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Écriture directe du solde par le serveur : jetons ajoutés ou retirés
-- -----------------------------------------------------------------------------
create or replace function public.companies_credits_to_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_delta integer;
	t record;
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
		for t in
			select id, grant_id from public.credit_tokens tk
			where tk.company_id = new.id and tk.status = 'available'
				and (tk.expires_at is null or tk.expires_at > now())
			order by tk.expires_at asc nulls last, tk.created_at asc, tk.id asc
			limit (-v_delta)
			for update
		loop
			update public.credit_tokens
			set status = 'adjusted', closed_at = now(), closed_reason = 'Ajustement du solde (serveur)'
			where id = t.id;
			insert into public.credit_transactions (company_id, grant_id, token_id, kind, quantity, reason)
			values (new.id, t.grant_id, t.id, 'adjust', -1, 'Ajustement du solde (serveur)');
		end loop;
	end if;
	perform public.credit_sync_cache(new.id);
	return null;
end;
$$;

-- Soldes recalculés d'après les jetons (identiques sauf écart de la reprise)
do $$
declare
	c record;
begin
	for c in select distinct company_id from public.credit_tokens loop
		perform public.credit_sync_cache(c.company_id);
	end loop;
end;
$$;

commit;
