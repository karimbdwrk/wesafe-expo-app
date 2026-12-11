-- 1. Profil public : le candidat choisit (Paramètres > Confidentialité) si
--    son profil est visible par tout le monde sur wesafeapp.fr/profile/<id>.
--    Désactivé par défaut. La table profiles n'est PAS ouverte à anon : la
--    page publique passe par la fonction public_candidate_profile(), qui ne
--    renvoie qu'une sélection de champs sans donnée sensible (ni téléphone,
--    ni email, ni date de naissance, ni sécurité sociale, ni numéros de
--    documents, ni fichiers).
-- 2. Préférences de notifications des centres de formation (les entreprises
--    et les candidats les ont déjà dans companies / profiles).
-- Idempotent.

alter table public.profiles
	add column if not exists is_public boolean not null default false;

alter table public.training_centers
	add column if not exists push_notifications boolean not null default true,
	add column if not exists email_notifications boolean not null default true;

-- Profil public d'un candidat, ou null s'il n'est pas public.
-- to_jsonb(...)->'champ' : une colonne absente donne null au lieu d'une erreur.
create or replace function public.public_candidate_profile(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
	select jsonb_build_object(
		'id', p.id,
		'firstname', j->'firstname',
		'lastname', j->'lastname',
		'avatar_url', j->'avatar_url',
		'category', j->'category',
		'city', j->'city',
		'department_code', j->'department_code',
		'age', case
			when nullif(j->>'birthday', '') is null then null
			else extract(year from age((j->>'birthday')::date))::int
		end,
		'gender', j->'gender',
		'languages', j->'languages',
		'driving_licenses', j->'driving_licenses',
		'former_soldier', j->'former_soldier',
		'is_beginner', j->'is_beginner',
		'profile_status', j->'profile_status',
		'id_verification_status', j->'id_verification_status',
		'created_at', j->'created_at',
		'cnaps', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', c.id,
				'type', to_jsonb(c)->'type',
				'name', to_jsonb(c)->'name',
				'status', to_jsonb(c)->'status',
				'expires_at', to_jsonb(c)->'expires_at'
			) order by c.created_at desc)
			from public.user_cnaps_cards c
			where c.user_id = p.id
		), '[]'::jsonb),
		'diplomas', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', d.id,
				'type', to_jsonb(d)->'type',
				'name', to_jsonb(d)->'name',
				'status', to_jsonb(d)->'status',
				'expires_at', to_jsonb(d)->'expires_at'
			) order by d.created_at desc)
			from public.user_diplomas d
			where d.user_id = p.id
		), '[]'::jsonb),
		'certs', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', ce.id,
				'type', to_jsonb(ce)->'type',
				'name', to_jsonb(ce)->'name',
				'status', to_jsonb(ce)->'status',
				'expires_at', to_jsonb(ce)->'expires_at'
			) order by ce.created_at desc)
			from public.user_certifications ce
			where ce.user_id = p.id
		), '[]'::jsonb),
		'experiences', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', e.id,
				'title', to_jsonb(e)->'title',
				'company', to_jsonb(e)->'company',
				'location', to_jsonb(e)->'location',
				'start_date', to_jsonb(e)->'start_date',
				'end_date', to_jsonb(e)->'end_date',
				'description', to_jsonb(e)->'description'
			) order by e.start_date desc nulls last)
			from public.experiences e
			where e.profile_id = p.id
		), '[]'::jsonb)
	)
	from public.profiles p
	cross join lateral (select to_jsonb(p) as j) x
	where p.id = p_id
		and p.is_public
		and coalesce(j->>'profile_status', '') <> 'deleted';
$$;

revoke all on function public.public_candidate_profile(uuid) from public;
grant execute on function public.public_candidate_profile(uuid) to anon, authenticated;
