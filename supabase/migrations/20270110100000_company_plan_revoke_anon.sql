-- =============================================================================
-- Formules entreprises : fonctions réservées aux utilisateurs connectés
-- =============================================================================
-- Complète 20270109090000_company_plan_features : sur Supabase, les privilèges
-- par défaut du schéma public donnent EXECUTE à anon sur toute nouvelle
-- fonction, malgré le « revoke … from public ». Les triggers ne s'exécutent
-- que pour des écritures d'utilisateurs connectés : anon n'en a pas besoin.
-- =============================================================================

revoke execute on function public.company_plan(uuid) from anon;
revoke execute on function public.application_company_plan(uuid) from anon;
