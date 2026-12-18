-- =============================================================================
-- Encarts publicitaires sur l'accueil candidat
-- =============================================================================
-- Publicités d'entreprises et de centres de formation, affichées sous « Bonjour »
-- dans l'app (carrousel 4:3). Gérées uniquement par le super admin depuis le site
-- (/dashboard/publicites, routes service role) ; le paiement se règle hors app
-- et hors site, directement entre WeSafe et l'annonceur.
--
--   • home_ads : visuel, annonceur, lien (web ou page de l'app), période
--     (dates de début et de fin incluses, heure de Paris), ciblage facultatif
--     par départements, par rayon autour d'un point et par métiers ;
--   • home_ad_daily_stats : affichages et clics par jour (sans lien vers les
--     utilisateurs, les comptes de démo ne sont pas comptés) ;
--   • candidate_home_ads() : publicités en cours qui visent le candidat connecté ;
--   • track_home_ad(ad, kind) : compte un affichage ou un clic ;
--   • bucket public home-ads : visuels (écriture service role uniquement).
--
-- Aucune lecture ni écriture directe des tables pour anon / authenticated.
-- Idempotente : peut être rejouée.
-- =============================================================================

-- 1. Publicités ---------------------------------------------------------------
create table if not exists public.home_ads (
	id uuid primary key default gen_random_uuid(),
	advertiser_name text not null check (char_length(btrim(advertiser_name)) between 1 and 120),
	advertiser_type text not null default 'company'
		check (advertiser_type in ('company', 'center', 'other')),
	title text not null check (char_length(btrim(title)) between 1 and 120),
	image_url text not null,
	image_path text,
	link_type text not null default 'none' check (link_type in ('none', 'url', 'app')),
	link_url text,
	app_route text,
	starts_on date not null,
	ends_on date not null,
	is_active boolean not null default true,
	department_codes text[] not null default '{}',
	geo_label text,
	geo_lat double precision,
	geo_lng double precision,
	geo_radius_km integer,
	category_codes text[] not null default '{}',
	sort_order integer not null default 0,
	notes text,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	constraint home_ads_period_check check (ends_on >= starts_on),
	constraint home_ads_link_check check (
		(link_type = 'none')
		or (link_type = 'url' and link_url ~* '^https?://')
		or (link_type = 'app' and app_route ~ '^/')
	),
	constraint home_ads_geo_check check (
		(geo_lat is null and geo_lng is null and geo_radius_km is null)
		or (geo_lat is not null and geo_lng is not null and geo_radius_km between 1 and 1000)
	)
);

create index if not exists home_ads_period_idx on public.home_ads (starts_on, ends_on) where is_active;

alter table public.home_ads enable row level security;

drop trigger if exists set_updated_at on public.home_ads;
create trigger set_updated_at before update on public.home_ads
	for each row execute function public.training_set_updated_at();

-- 2. Statistiques -------------------------------------------------------------
create table if not exists public.home_ad_daily_stats (
	ad_id uuid not null references public.home_ads (id) on delete cascade,
	day date not null,
	impressions integer not null default 0,
	clicks integer not null default 0,
	primary key (ad_id, day)
);

alter table public.home_ad_daily_stats enable row level security;

-- 3. Publicités du candidat connecté --------------------------------------------
create or replace function public.candidate_home_ads()
returns table (
	id uuid,
	advertiser_name text,
	title text,
	image_url text,
	link_type text,
	link_url text,
	app_route text
)
language sql
stable
security definer
set search_path = public
as $$
	with me as (
		select p.department_code, p.latitude, p.longitude,
			coalesce(
				(select array_agg(c) from jsonb_array_elements_text(
					case when jsonb_typeof(p.job_categories) = 'array' then p.job_categories else '[]'::jsonb end
				) c),
				'{}'
			) as categories
		from public.profiles p
		where p.id = auth.uid()
	)
	select a.id, a.advertiser_name, a.title, a.image_url, a.link_type, a.link_url, a.app_route
	from public.home_ads a, me
	where a.is_active
		and (now() at time zone 'Europe/Paris')::date between a.starts_on and a.ends_on
		-- Zone : toute la France, ou un département visé, ou dans le rayon
		and (
			(cardinality(a.department_codes) = 0 and a.geo_lat is null)
			or me.department_code = any(a.department_codes)
			or (
				a.geo_lat is not null and me.latitude is not null and me.longitude is not null
				and 2 * 6371 * asin(sqrt(
					power(sin(radians(me.latitude - a.geo_lat) / 2), 2)
					+ cos(radians(a.geo_lat)) * cos(radians(me.latitude))
						* power(sin(radians(me.longitude - a.geo_lng) / 2), 2)
				)) <= a.geo_radius_km
			)
		)
		-- Métiers : tous, ou au moins un métier du candidat
		and (cardinality(a.category_codes) = 0 or a.category_codes && me.categories)
	order by a.sort_order, a.starts_on desc, a.created_at desc
	limit 5;
$$;

revoke all on function public.candidate_home_ads() from public, anon;
grant execute on function public.candidate_home_ads() to authenticated;

-- 4. Affichages et clics ------------------------------------------------------
create or replace function public.track_home_ad(p_ad uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
	v_day date := (now() at time zone 'Europe/Paris')::date;
begin
	if auth.uid() is null or p_kind not in ('impression', 'click') then
		return;
	end if;
	-- Les comptes de démo ne faussent pas les chiffres des annonceurs
	if public.is_demo_id(auth.uid()) then
		return;
	end if;
	if not exists (select 1 from public.home_ads where id = p_ad) then
		return;
	end if;

	insert into public.home_ad_daily_stats (ad_id, day, impressions, clicks)
	values (
		p_ad, v_day,
		case when p_kind = 'impression' then 1 else 0 end,
		case when p_kind = 'click' then 1 else 0 end
	)
	on conflict (ad_id, day) do update
	set impressions = home_ad_daily_stats.impressions + excluded.impressions,
		clicks = home_ad_daily_stats.clicks + excluded.clicks;
end;
$$;

revoke all on function public.track_home_ad(uuid, text) from public, anon;
grant execute on function public.track_home_ad(uuid, text) to authenticated;

-- 5. Visuels -------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-ads', 'home-ads', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = true,
	file_size_limit = excluded.file_size_limit,
	allowed_mime_types = excluded.allowed_mime_types;
