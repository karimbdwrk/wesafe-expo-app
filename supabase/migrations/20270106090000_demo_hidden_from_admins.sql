-- =============================================================================
-- Bac à sable de démo : rien de la démo ne remonte aux admins
-- =============================================================================
-- Complète 20270105090000 (plus de lecture des tables de démo par les admins) :
--   1. Notifications : un compte de démo ne peut notifier qu'un compte de démo
--      (ex. « Nouveau centre à vérifier » envoyé au super admin), et un vrai
--      compte ne voit aucune notification venant de la démo.
--   2. Messagerie support : fermée aux comptes de démo, et leurs conversations
--      ne sont pas visibles des admins.
--   3. File de validation formation (fonction security definer, hors RLS) :
--      sans les centres, documents et formateurs de démo.
-- =============================================================================

-- 1. Notifications -------------------------------------------------------------
do $$
begin
	if to_regclass('public.notifications') is null then
		return;
	end if;

	drop policy if exists demo_sandbox_write on public.notifications;
	create policy demo_sandbox_write on public.notifications
		as restrictive for insert to authenticated
		with check (public.is_demo_id(recipient_id) = (select public.is_demo_viewer()));

	drop policy if exists demo_sandbox_read on public.notifications;
	create policy demo_sandbox_read on public.notifications
		as restrictive for select to anon, authenticated
		using (
			(select public.is_demo_viewer())
			or not (public.is_demo_id(actor_id) or coalesce(entity_id::text like 'de300000-%', false))
		);
end;
$$;

-- 2. Messagerie support ----------------------------------------------------------
do $$
begin
	if to_regclass('public.support_conversations') is not null
		and exists (
			select 1 from information_schema.columns
			where table_schema = 'public' and table_name = 'support_conversations' and column_name = 'user_id'
		)
	then
		drop policy if exists demo_sandbox_read on public.support_conversations;
		create policy demo_sandbox_read on public.support_conversations
			as restrictive for select to anon, authenticated
			using (not public.is_demo_id(user_id));
		drop policy if exists demo_sandbox_write on public.support_conversations;
		create policy demo_sandbox_write on public.support_conversations
			as restrictive for insert to authenticated
			with check (not (select public.is_demo_viewer()));
	end if;

	if to_regclass('public.support_messages') is not null
		and exists (
			select 1 from information_schema.columns
			where table_schema = 'public' and table_name = 'support_messages' and column_name = 'sender_id'
		)
	then
		drop policy if exists demo_sandbox_read on public.support_messages;
		create policy demo_sandbox_read on public.support_messages
			as restrictive for select to anon, authenticated
			using (not public.is_demo_id(sender_id));
		drop policy if exists demo_sandbox_write on public.support_messages;
		create policy demo_sandbox_write on public.support_messages
			as restrictive for insert to authenticated
			with check (not (select public.is_demo_viewer()));
	end if;
end;
$$;

-- 3. File de validation formation -------------------------------------------------
-- La fonction d'origine est conservée sous un autre nom (accès retiré) et
-- enveloppée : même signature, sans les lignes de démo.
do $$
begin
	if to_regprocedure('public.admin_training_review_queue_all()') is null
		and to_regprocedure('public.admin_training_review_queue()') is not null
	then
		alter function public.admin_training_review_queue() rename to admin_training_review_queue_all;
	end if;
end;
$$;

revoke execute on function public.admin_training_review_queue_all() from public, anon, authenticated;

create or replace function public.admin_training_review_queue()
returns table (
	kind text,
	item_id uuid,
	owner_id uuid,
	owner_name text,
	label text,
	category_code text,
	doc_type text,
	file_path text,
	issued_at date,
	expires_at date,
	number text,
	documents_pending integer,
	submitted_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
	-- admin_training_review_queue_all() vérifie que l'appelant est admin (auth.uid())
	select q.* from public.admin_training_review_queue_all() q
	where not public.is_demo_id(q.owner_id);
$$;

revoke execute on function public.admin_training_review_queue() from public, anon;
grant execute on function public.admin_training_review_queue() to authenticated;
