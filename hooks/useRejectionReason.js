import { useEffect, useState } from "react";

import { createSupabaseClient } from "@/lib/supabase";

/**
 * Motif du refus saisi par l'équipe WeSafe, lu dans une table privée
 * (titulaire + admins) : profile_sensitive (pièce d'identité, sécurité sociale,
 * signature d'un candidat) ou company_review_reasons (K-BIS, signature, tampon
 * d'une entreprise) — migrations 20270201090000 et 20270202090000.
 * Rien n'est lu tant que le document n'est pas refusé ; table ou colonne
 * absente = pas de motif.
 */
export default function useRejectionReason({ table, column, id, status, accessToken }) {
	const [reason, setReason] = useState(null);
	useEffect(() => {
		if (status !== "rejected" || !id || !accessToken || !table) {
			setReason(null);
			return;
		}
		let cancelled = false;
		createSupabaseClient(accessToken)
			.from(table)
			.select("*")
			.eq("id", id)
			.maybeSingle()
			.then(({ data }) => {
				if (!cancelled) setReason(data?.[column] || null);
			});
		return () => {
			cancelled = true;
		};
	}, [table, column, id, status, accessToken]);
	return reason;
}

/** Explication d'un statut, précédée du motif du refus s'il y en a un. */
export const describeWithReason = (description, status, reason) =>
	status === "rejected" && reason ? `Motif : ${reason}\n${description}` : description;
