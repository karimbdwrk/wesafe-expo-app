-- =============================================================================
-- WeSafe — Admins du dashboard web reconnus par la feature formation
-- =============================================================================
-- Le dashboard web (wesafe-dashboard) identifie ses administrateurs par la
-- table historique public.admins (id = auth.users.id, role 'admin' |
-- 'super_admin'). La phase 0 avait créé public.wesafe_admins, qui ne contenait
-- que le SUPERADMIN_ID : les autres admins du dashboard ne pouvaient ni voir la
-- file de validation, ni lire les justificatifs, ni valider centres et
-- formateurs.
--
-- is_wesafe_admin() lit désormais les deux tables. Toutes les RPC admin, les
-- RLS et les policies Storage passent par cette fonction : rien d'autre à
-- modifier. wesafe_admins reste utilisable (admin hors dashboard).
--
-- Idempotent : peut être réexécuté sans effet de bord.
-- =============================================================================

create or replace function public.is_wesafe_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select exists (select 1 from public.wesafe_admins where user_id = auth.uid())
		or exists (
			select 1 from public.admins
			where id = auth.uid() and role in ('admin', 'super_admin')
		);
$$;
