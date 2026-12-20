-- Messagerie des candidatures (public.messages) : activer la RLS.
--
-- Avant : RLS désactivée, toute personne munie de la clé anon pouvait lire,
-- écrire, modifier et supprimer toutes les conversations candidat ↔ entreprise.
--
-- Après (mêmes usages que l'app et le site) :
--   - lecture : les deux parties de la candidature (application_party()) et
--     les admins ;
--   - envoi : une partie de la candidature, en son nom (sender_id = auth.uid()) ;
--     la formule de l'entreprise reste contrôlée par le trigger plan_guard ;
--   - modification : uniquement l'accusé de lecture (colonne is_read), par le
--     destinataire ;
--   - suppression : aucune côté client.
--
-- delete_conversation_notifications() (SECURITY DEFINER, appelable par tous)
-- pouvait effacer les notifications de n'importe quel utilisateur : réservée
-- désormais aux parties de la candidature.
--
-- Idempotente.

alter table public.messages enable row level security;

revoke all on public.messages from anon;
revoke all on public.messages from authenticated;
grant select, insert on public.messages to authenticated;
-- Seul l'accusé de lecture est modifiable
grant update (is_read) on public.messages to authenticated;

drop policy if exists "Messages : lecture par les parties" on public.messages;
create policy "Messages : lecture par les parties" on public.messages
	for select to authenticated
	using (public.application_party(apply_id) is not null or (select public.is_wesafe_admin()));

drop policy if exists "Messages : envoi par une partie" on public.messages;
create policy "Messages : envoi par une partie" on public.messages
	for insert to authenticated
	with check (sender_id = (select auth.uid()) and public.application_party(apply_id) is not null);

drop policy if exists "Messages : lu par le destinataire" on public.messages;
create policy "Messages : lu par le destinataire" on public.messages
	for update to authenticated
	using (sender_id <> (select auth.uid()) and public.application_party(apply_id) is not null)
	with check (sender_id <> (select auth.uid()) and public.application_party(apply_id) is not null);

create or replace function public.delete_conversation_notifications(p_recipient_id uuid, p_apply_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	-- Seules les parties de la candidature peuvent nettoyer ses notifications
	if public.application_party(p_apply_id) is null and not public.is_wesafe_admin() then
		return;
	end if;
	delete from public.notifications
	where recipient_id = p_recipient_id
		and type = 'message'
		and entity_type = 'message'
		and entity_id = p_apply_id;
end;
$$;

revoke all on function public.delete_conversation_notifications(uuid, uuid) from public, anon;
grant execute on function public.delete_conversation_notifications(uuid, uuid) to authenticated;
