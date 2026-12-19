-- Messagerie centre ↔ inscrit : comme pour les candidatures aux offres
-- (le candidat écrit au recruteur une fois sélectionné), le candidat peut
-- écrire au centre dès que son inscription est confirmée, sans attendre que
-- le centre ouvre la conversation. Avant confirmation, il répond une fois que
-- le centre a écrit (règle inchangée). Offres centre Plus / Premium toujours
-- exigées. Idempotent.

-- Statut d'une réservation (lecture hors RLS, pour la politique d'envoi)
create or replace function public.booking_status_of(p_booking uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
	select status from public.training_bookings where id = p_booking;
$$;

revoke execute on function public.booking_status_of(uuid) from public, anon;
grant execute on function public.booking_status_of(uuid) to authenticated;

drop policy if exists "Messages réservation : envoi" on public.training_booking_messages;
create policy "Messages réservation : envoi"
	on public.training_booking_messages for insert
	to authenticated
	with check (
		sender_id = auth.uid()
		and public.center_plan_has_messaging(
			public.center_plan_of(public.booking_center_of(booking_id))
		)
		and (
			auth.uid() = public.booking_center_of(booking_id)
			or (
				auth.uid() = public.booking_candidate_of(booking_id)
				and (
					public.booking_status_of(booking_id) = 'confirmed'
					or public.booking_center_has_written(booking_id)
				)
			)
		)
	);
