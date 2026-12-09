/**
 * Réservations de formations : « Mes formations » pour un candidat,
 * réservations reçues pour un centre (même route, pour les notifications).
 */
import React from "react";
import { Stack } from "expo-router";

import CandidateBookingsList from "@/components/CandidateBookingsList";
import CenterBookingsList from "@/components/CenterBookingsList";
import { useAuth } from "@/context/AuthContext";

export default function TrainingBookings() {
	const { role } = useAuth();
	const isCenter = role === "center";
	return (
		<>
			<Stack.Screen
				options={{
					headerTitle: isCenter ? "Réservations" : "Mes formations",
				}}
			/>
			{isCenter ? <CenterBookingsList /> : <CandidateBookingsList />}
		</>
	);
}
