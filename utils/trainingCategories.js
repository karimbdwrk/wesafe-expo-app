/**
 * Catégories de formation (table training_categories, lisible par tous),
 * chargées une fois puis gardées en mémoire pour la session.
 */
import { useEffect, useState } from "react";

import { createSupabaseClient } from "@/lib/supabase";

let cache = null;
let inflight = null;

export const fetchTrainingCategories = async (accessToken) => {
	if (cache) return cache;
	if (!inflight) {
		inflight = createSupabaseClient(accessToken)
			.from("training_categories")
			.select("code, family, label, sort_order")
			.eq("is_active", true)
			.order("sort_order")
			.then(({ data, error }) => {
				inflight = null;
				if (error) throw error;
				cache = data || [];
				return cache;
			});
	}
	return inflight;
};

/** Hook : { categories, byCode, loading, error }. */
export const useTrainingCategories = (accessToken) => {
	const [categories, setCategories] = useState(cache || []);
	const [loading, setLoading] = useState(!cache);
	const [error, setError] = useState(null);

	useEffect(() => {
		if (cache) return;
		let active = true;
		fetchTrainingCategories(accessToken)
			.then((data) => active && setCategories(data))
			.catch((e) => {
				console.error("Catégories de formation :", e);
				if (active) setError(e);
			})
			.finally(() => active && setLoading(false));
		return () => {
			active = false;
		};
	}, [accessToken]);

	const byCode = Object.fromEntries(categories.map((c) => [c.code, c]));
	return { categories, byCode, loading, error };
};
