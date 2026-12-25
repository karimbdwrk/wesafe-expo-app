/**
 * E-mails de décision (profil, entreprise, K-BIS, documents) : l'appelant doit
 * être le super admin historique, ou un admin du site qui a le droit
 * « Valider » sur l'une des rubriques concernées (RPC admin_can de la migration
 * 20270113090000, lue avec le jeton de l'appelant : auth.uid() = lui).
 */
// deno-lint-ignore no-explicit-any
type Client = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

export const SUPERADMIN_ID = "c5f72d6f-7ab4-4e19-8b3b-12714740efad";

export async function canSendDecisionEmail(client: Client, userId: string, modules: string[]): Promise<boolean> {
	if (userId === SUPERADMIN_ID) return true;
	for (const module of modules) {
		const { data, error } = await client.rpc("admin_can", { p_module: module, p_action: "validate" });
		if (!error && data === true) return true;
	}
	return false;
}
