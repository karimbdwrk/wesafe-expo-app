/**
 * Choix de la durée du sponsoring d'une offre (prix HT de la grille du site,
 * utils/billingPlans.js), avant le paiement dans une feuille de l'app
 * (utils/openCheckout.js).
 */
import React from "react";
import { View } from "react-native";
import { Lock, Sparkles } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
} from "@/components/ui/actionsheet";
import PressableScale from "@/components/PressableScale";
import { euros, ttcLabel, useBillingGrid } from "@/utils/billingPlans";

export default function SponsorSheet({ palette, isOpen, onClose, onChoose }) {
	const grid = useBillingGrid();
	const options = grid.sponsorship ?? [];

	return (
		<Actionsheet isOpen={isOpen} onClose={onClose}>
			<ActionsheetBackdrop />
			<ActionsheetContent
				style={{
					borderWidth: 0,
					backgroundColor: palette.background,
					paddingHorizontal: 20,
					paddingBottom: 28,
				}}>
				<ActionsheetDragIndicatorWrapper>
					<ActionsheetDragIndicator style={{ backgroundColor: palette.border }} />
				</ActionsheetDragIndicatorWrapper>
				<View style={{ width: "100%", gap: 16, paddingTop: 8 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
						<View
							style={{
								width: 40,
								height: 40,
								borderRadius: 12,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint20,
							}}>
							<Sparkles size={20} color={palette.tint} />
						</View>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								accessibilityRole='header'
								style={{
									fontSize: 18,
									lineHeight: 23,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								Sponsoriser l’offre
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								En tête des résultats pendant toute la durée choisie.
							</Text>
						</View>
					</View>

					<View
						style={{
							borderRadius: 14,
							overflow: "hidden",
							backgroundColor: palette.cardBackground,
						}}>
						{options.map((o, i) => (
							<PressableScale
								key={o.key}
								onPress={() => onChoose(o.key)}
								accessibilityRole='button'
								accessibilityLabel={`${o.label}, ${euros(o.priceHT)} hors taxes`}
								accessibilityHint='Ouvre le paiement sécurisé'
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									minHeight: 60,
									paddingHorizontal: 16,
									borderTopWidth: i ? 1 : 0,
									borderTopColor: palette.border,
								}}>
								<View style={{ flex: 1, gap: 2 }}>
									<Text
										style={{
											fontSize: 16,
											lineHeight: 21,
											fontFamily: "Inter_600SemiBold",
											color: palette.text,
										}}>
										{o.label}
									</Text>
									<Text style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
										{ttcLabel(o.priceHT, grid)}
									</Text>
								</View>
								<Text
									style={{
										fontSize: 16,
										fontFamily: "Inter_600SemiBold",
										fontVariant: ["tabular-nums"],
										color: palette.text,
									}}>
									{`${euros(o.priceHT)} HT`}
								</Text>
							</PressableScale>
						))}
					</View>

					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 6,
						}}>
						<Lock size={12} color={palette.muted} />
						<Text style={{ fontSize: 12, lineHeight: 16, color: palette.muted }}>
							Paiement sécurisé par Stripe, sans quitter l’app
						</Text>
					</View>
				</View>
			</ActionsheetContent>
		</Actionsheet>
	);
}
