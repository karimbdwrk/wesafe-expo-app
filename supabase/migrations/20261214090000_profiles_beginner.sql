-- Profil « Je débute dans la sécurité » : candidat sans carte professionnelle
-- ni diplôme, qui veut se former pour entrer dans le métier.
-- - la vérification du profil ne porte que sur l'identité (pas de document pro attendu) ;
-- - il peut réserver des formations (comme tout candidat) ;
-- - il ne peut pas postuler aux offres d'emploi tant qu'il est débutant
--   (il faut une carte professionnelle CNAPS pour exercer).
-- Idempotent.

alter table public.profiles
	add column if not exists is_beginner boolean not null default false;

comment on column public.profiles.is_beginner is
	'Candidat qui débute dans la sécurité (pas encore de carte pro ni de diplôme) : ne peut pas postuler aux offres.';

-- Refus en base d'une candidature d'un profil débutant (l'app bloque déjà avant)
create or replace function public.applications_block_beginners()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if exists (
		select 1 from public.profiles
		where id = new.candidate_id and is_beginner
	) then
		raise exception 'Profil débutant : ajoutez votre carte professionnelle pour postuler.'
			using errcode = 'P0001';
	end if;
	return new;
end;
$$;

drop trigger if exists applications_block_beginners on public.applications;
create trigger applications_block_beginners
	before insert on public.applications
	for each row execute function public.applications_block_beginners();
