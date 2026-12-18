-- =============================================================================
-- Démo désactivée : les comptes de démo connectés sont déconnectés
-- =============================================================================
-- Complète 20270104090000_demo_sandbox (demo_apply_ban) :
--   • bannissement jusqu'à une date lointaine plutôt que 'infinity' : le service
--     d'authentification lit banned_until comme une date ordinaire ;
--   • à la désactivation, les sessions des comptes de démo sont supprimées : le
--     rafraîchissement du jeton échoue et /auth/v1/user répond « session
--     introuvable », ce qui renvoie l'app et le site à la connexion.
-- Idempotente : peut être rejouée.
-- =============================================================================

create or replace function public.demo_apply_ban()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	update auth.users
	set banned_until = case when public.demo_enabled() then null else now() + interval '100 years' end,
		updated_at = now()
	where public.is_demo_id(id);

	if not public.demo_enabled() then
		-- Les jetons de rafraîchissement suivent leur session (suppression en cascade)
		delete from auth.sessions where public.is_demo_id(user_id);
	end if;
end;
$$;

-- Comptes déjà bannis avec 'infinity' : ramenés à une date ordinaire
update auth.users
set banned_until = now() + interval '100 years', updated_at = now()
where public.is_demo_id(id) and banned_until = 'infinity'::timestamptz;
