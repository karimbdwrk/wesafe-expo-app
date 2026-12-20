-- Journal des paiements des entreprises (public.transactions) : activer la RLS.
--
-- Avant : RLS désactivée, toute personne munie de la clé anon pouvait lire et
-- écrire tout l'historique de paiement (la politique « Droits admin : lecture »
-- existait mais restait sans effet).
--
-- Après :
--   - lecture : l'entreprise voit ses propres lignes, les admins voient tout
--     (la politique restrictive « Droits admin : lecture » s'ajoute pour les
--     admins aux droits limités) ; bac à sable de démo isolé comme ailleurs ;
--   - écriture : serveur uniquement (service role : webhook Stripe, site,
--     fonction job_charge_last_minute_credit). Aucune politique d'écriture
--     pour les clients.
--
-- Compatibilité : les anciennes versions de l'app insèrent encore une ligne
-- « last_minute_credit_used » après une publication Last Minute. Le trigger
-- skip_client_credit_usage (migration 20270115090000) l'ignore avant le contrôle
-- RLS : l'insertion ne renvoie pas d'erreur. Le droit INSERT reste donc accordé
-- à authenticated, sans politique qui l'autorise.
--
-- Idempotente.

alter table public.transactions enable row level security;

revoke all on public.transactions from anon;
revoke update, delete, truncate on public.transactions from authenticated;
grant select, insert on public.transactions to authenticated;

drop policy if exists "Entreprise : lecture de ses transactions" on public.transactions;
create policy "Entreprise : lecture de ses transactions" on public.transactions
	for select to authenticated
	using (company_id = (select auth.uid()) or (select public.is_wesafe_admin()));

-- Bac à sable de démo : même règle que les autres tables (20270105090000)
drop policy if exists demo_sandbox_read_company_id on public.transactions;
create policy demo_sandbox_read_company_id on public.transactions
	as restrictive for select to anon, authenticated
	using (
		public.is_demo_id(company_id) = (select public.is_demo_viewer())
		and (not public.is_demo_id(company_id) or (select public.demo_enabled()))
	);
