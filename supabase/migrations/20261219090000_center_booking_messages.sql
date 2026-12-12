-- Messagerie centre ↔ inscrit, une conversation par réservation
-- (offres Plus et Premium, comme la messagerie candidatures des entreprises).
--   • le centre écrit s'il a une offre payante ;
--   • le candidat répond une fois que le centre a écrit (il n'ouvre pas la
--     conversation, même règle que pour les candidatures) ;
--   • le destinataire reçoit une notification (pas s'il est déjà sur la
--     conversation : présence user_presence, comme MessageThread) ;
--   • Realtime activé sur la table.
-- Idempotent.

-- Centre d'une réservation
create or replace function public.booking_center_of(p_booking uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select t.center_id
	from public.training_bookings b
	join public.training_sessions s on s.id = b.session_id
	join public.trainings t on t.id = s.training_id
	where b.id = p_booking;
$$;

-- Candidat d'une réservation
create or replace function public.booking_candidate_of(p_booking uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
	select candidate_id from public.training_bookings where id = p_booking;
$$;

-- Offres qui donnent accès aux messageries (inscrits et support)
create or replace function public.center_plan_has_messaging(p_plan text)
returns boolean
language sql
immutable
as $$
	select p_plan in ('center_plus', 'center_premium');
$$;

create table if not exists public.training_booking_messages (
	id uuid primary key default gen_random_uuid(),
	booking_id uuid not null references public.training_bookings (id) on delete cascade,
	sender_id uuid not null references auth.users (id) on delete cascade,
	body text not null check (length(trim(body)) between 1 and 2000),
	is_read boolean not null default false,
	created_at timestamptz not null default now()
);

create index if not exists training_booking_messages_booking_idx
	on public.training_booking_messages (booking_id, created_at);

-- Le centre a-t-il déjà écrit dans la conversation ?
create or replace function public.booking_center_has_written(p_booking uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (
		select 1 from public.training_booking_messages m
		where m.booking_id = p_booking
			and m.sender_id = public.booking_center_of(p_booking)
	);
$$;

grant execute on function public.booking_center_of(uuid) to authenticated;
grant execute on function public.booking_candidate_of(uuid) to authenticated;
grant execute on function public.booking_center_has_written(uuid) to authenticated;

alter table public.training_booking_messages enable row level security;

drop policy if exists "Messages réservation : participants" on public.training_booking_messages;
create policy "Messages réservation : participants"
	on public.training_booking_messages for select
	to authenticated
	using (
		auth.uid() = public.booking_center_of(booking_id)
		or auth.uid() = public.booking_candidate_of(booking_id)
		or public.is_wesafe_admin()
	);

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
				and public.booking_center_has_written(booking_id)
			)
		)
	);

-- Seul « lu » se modifie, par le destinataire
drop policy if exists "Messages réservation : lecture" on public.training_booking_messages;
create policy "Messages réservation : lecture"
	on public.training_booking_messages for update
	to authenticated
	using (
		sender_id <> auth.uid()
		and (
			auth.uid() = public.booking_center_of(booking_id)
			or auth.uid() = public.booking_candidate_of(booking_id)
		)
	);

revoke update on public.training_booking_messages from authenticated;
grant update (is_read) on public.training_booking_messages to authenticated;
grant select, insert on public.training_booking_messages to authenticated;

-- Notification au destinataire
create or replace function public.training_booking_messages_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_center uuid := public.booking_center_of(new.booking_id);
	v_candidate uuid := public.booking_candidate_of(new.booking_id);
	v_recipient uuid;
	v_title text;
begin
	v_recipient := case when new.sender_id = v_center then v_candidate else v_center end;
	if v_recipient is null then
		return new;
	end if;

	-- Destinataire déjà sur la conversation : pas de notification
	if exists (
		select 1 from public.user_presence p
		where p.user_id = v_recipient
			and p.apply_id::text = new.booking_id::text
			and p.last_seen > now() - interval '5 seconds'
	) then
		return new;
	end if;

	if new.sender_id = v_center then
		select coalesce(name, 'Centre de formation') into v_title
		from public.training_centers where id = v_center;
	else
		select coalesce(nullif(trim(concat_ws(' ', firstname, lastname)), ''), 'Candidat') into v_title
		from public.profiles where id = v_candidate;
	end if;

	-- Une seule notification non lue par conversation
	delete from public.notifications
	where recipient_id = v_recipient
		and type = 'training_booking_message'
		and entity_id = new.booking_id
		and coalesce(is_read, false) = false;

	perform public.training_notify(
		v_recipient,
		'training_booking_message',
		coalesce(v_title, 'Nouveau message'),
		left(new.body, 140),
		'training_booking_message',
		new.booking_id,
		jsonb_build_object('booking_id', new.booking_id)
	);
	return new;
end;
$$;

drop trigger if exists notify_message on public.training_booking_messages;
create trigger notify_message after insert on public.training_booking_messages
	for each row execute function public.training_booking_messages_notify();

-- Realtime
do $$
begin
	if not exists (
		select 1 from pg_publication_tables
		where pubname = 'supabase_realtime'
			and schemaname = 'public'
			and tablename = 'training_booking_messages'
	) then
		alter publication supabase_realtime add table public.training_booking_messages;
	end if;
end;
$$;
