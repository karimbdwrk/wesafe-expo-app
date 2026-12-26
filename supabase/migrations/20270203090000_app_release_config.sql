-- Nouvelle version de l'app sur les stores : popup « Nouvelle version
-- disponible » dans l'app (components/StoreUpdatePrompt.jsx), réglée par le
-- super admin sur le site (/dashboard/version-app).
--
-- Une ligne par plateforme :
-- - latest_version : dernière version publiée sur le store (à renseigner une
--   fois la version validée par Apple / Google) ; en dessous → popup que
--   l'utilisateur peut repousser (« Plus tard », une fois par version) ;
-- - min_version : en dessous → popup bloquante (mise à jour obligatoire) ;
-- - message : texte affiché (nouveautés), facultatif.
-- Versions au format 2.1.6 (chiffres et points). Lecture publique (aussi avant
-- la connexion), écriture par les super admins seulement.

create table if not exists public.app_release_config (
	platform text primary key check (platform in ('ios', 'android')),
	latest_version text check (latest_version ~ '^\d+(\.\d+){0,3}$'),
	min_version text check (min_version ~ '^\d+(\.\d+){0,3}$'),
	message text check (char_length(message) <= 500),
	updated_at timestamptz not null default now(),
	updated_by uuid references auth.users (id) on delete set null
);

comment on table public.app_release_config is
	'Dernière version et version minimale de l''app par store (popup de mise à jour), réglées par le super admin';

insert into public.app_release_config (platform)
values ('ios'), ('android')
on conflict (platform) do nothing;

alter table public.app_release_config enable row level security;
revoke all on public.app_release_config from anon, authenticated;
grant select on public.app_release_config to anon, authenticated;
grant update (latest_version, min_version, message) on public.app_release_config to authenticated;

drop policy if exists "Versions lisibles par tous" on public.app_release_config;
create policy "Versions lisibles par tous"
	on public.app_release_config for select
	to anon, authenticated
	using (true);

drop policy if exists "Versions modifiées par les super admins" on public.app_release_config;
create policy "Versions modifiées par les super admins"
	on public.app_release_config for update
	to authenticated
	using (public.is_super_admin())
	with check (public.is_super_admin());

create or replace function public.app_release_config_touch()
returns trigger
language plpgsql
as $$
begin
	new.latest_version := nullif(btrim(coalesce(new.latest_version, '')), '');
	new.min_version := nullif(btrim(coalesce(new.min_version, '')), '');
	new.message := nullif(btrim(coalesce(new.message, '')), '');
	new.updated_at := now();
	new.updated_by := auth.uid();
	return new;
end;
$$;

drop trigger if exists app_release_config_touch on public.app_release_config;
create trigger app_release_config_touch
	before update on public.app_release_config
	for each row execute function public.app_release_config_touch();
