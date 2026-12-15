-- Correctif de 20261226090000 (fin de la lecture publique des notifications).
--
-- Problème : l'app crée des notifications pour un autre utilisateur en
-- demandant la ligne créée en retour (supabase-js `.insert().select()` dans
-- MessageThread, `create()` de DataContext avec Prefer: return=representation).
-- Le retour exige le droit de lire la ligne : sans auteur (actor_id NULL),
-- l'expéditeur ne la voit plus, et toute l'insertion est refusée (42501
-- « new row violates row-level security policy »).
--
-- Correctif : une notification insérée par un utilisateur connecté sans
-- auteur prend l'utilisateur comme auteur. Il peut alors relire ce qu'il
-- vient d'écrire (policy « Users can read own notifications ») ; le
-- destinataire la lit toujours via recipient_id. Les insertions faites par le
-- serveur (fonctions security definer, cron, service role) ne passent pas par
-- le rôle authenticated et restent sans auteur.
-- Corrige aussi les versions de l'app déjà installées, sans mise à jour.
-- Idempotente : peut être réexécutée.

create or replace function public.notifications_default_actor()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if new.actor_id is null and current_user = 'authenticated' and auth.uid() is not null then
		new.actor_id := auth.uid();
	end if;
	return new;
end;
$$;

drop trigger if exists notifications_default_actor on public.notifications;
create trigger notifications_default_actor
	before insert on public.notifications
	for each row execute function public.notifications_default_actor();
