/**
 * Écran empilé du catalogue des formations (liens du site, « Mes formations »).
 * Le paramètre `category` présélectionne une catégorie.
 */
import React from "react";
import { useLocalSearchParams } from "expo-router";

import TrainingsCatalog from "@/components/TrainingsCatalog";

export default function Trainings() {
	const { category } = useLocalSearchParams();
	return <TrainingsCatalog initialCategory={category || null} />;
}
