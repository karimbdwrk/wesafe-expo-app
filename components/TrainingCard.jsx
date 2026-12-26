/**
 * Carte d'une formation du catalogue public : catégorie, intitulé, centre,
 * prochaine session et places restantes, prix indicatif et financements.
 */
import React from "react";
import { View } from "react-native";
import { CalendarDays, MapPin } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import VerifiedBadge, { isVerifiedCenter } from "@/components/VerifiedBadge";
import {
	FUNDING_OPTIONS,
	formatPrice,
	formatSessionDates,
	seatsLeft,
} from "@/constants/trainingCatalog";

export default function TrainingCard({
	palette,
	training,
	categoryLabel,
	onPress,
	// Carrousel : la carte remplit la hauteur de la rangée (cartes alignées)
	fill = false,
}) {
	const next = training.openSessions?.[0];
	const left = next ? seatsLeft(next) : 0;
	const more = (training.openSessions?.length || 0) - 1;
	const center = training.training_centers;
	const place =
		training.location_type === "remote"
			? "À distance"
			: training.city || center?.city || "";
	const funding = FUNDING_OPTIONS.filter((f) =>
		(training.funding_options || []).includes(f.code),
	);

	return (
		<PressableScale
			onPress={onPress}
			style={fill ? { flex: 1 } : undefined}
			accessibilityRole='button'
			accessibilityLabel={[
				training.title,
				center?.name,
				next && formatSessionDates(next.start_date, next.end_date),
			]
				.filter(Boolean)
				.join(", ")}>
			<View
				style={{
					flex: fill ? 1 : undefined,
					borderRadius: 12,
					borderCurve: "continuous",
					padding: 16,
					gap: 10,
					backgroundColor: palette.cardBackground,
					borderWidth: 1,
					borderColor: palette.border,
				}}>
				<View style={{ gap: 2 }}>
					<Text
						numberOfLines={1}
						style={{
							fontSize: 12,
							lineHeight: 16,
							letterSpacing: 0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{categoryLabel}
					</Text>
					<Text
						numberOfLines={2}
						style={{
							fontSize: 17,
							lineHeight: 22,
							letterSpacing: -0.2,
							fontFamily: "Inter_600SemiBold",
							color: palette.text,
						}}>
						{training.title}
					</Text>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 4,
						}}>
						<Text
							numberOfLines={1}
							style={{
								flexShrink: 1,
								fontSize: 14,
								lineHeight: 19,
								color: palette.muted,
							}}>
							{center?.name || "Centre de formation"}
						</Text>
						<VerifiedBadge
							palette={palette}
							kind="center"
							verified={isVerifiedCenter(center)}
							size={13}
						/>
					</View>
				</View>

				<View style={{ gap: 6 }}>
					{next ? (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
							}}>
							<CalendarDays size={14} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{
									flex: 1,
									fontSize: 13,
									lineHeight: 18,
									color: palette.text,
									fontVariant: ["tabular-nums"],
								}}>
								{formatSessionDates(
									next.start_date,
									next.end_date,
								)}
								{more > 0
									? ` · +${more} session${more > 1 ? "s" : ""}`
									: ""}
							</Text>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_500Medium",
									color:
										left <= 3
											? palette.warning
											: palette.muted,
									fontVariant: ["tabular-nums"],
								}}>
								{left} place{left > 1 ? "s" : ""}
							</Text>
						</View>
					) : null}
					{place ? (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
							}}>
							<MapPin size={14} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{
									flex: 1,
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								{place}
							</Text>
						</View>
					) : null}
				</View>

				{training.price_cents != null || funding.length ? (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 6,
						}}>
						{training.price_cents != null ? (
							<Text
								style={{
									marginRight: 4,
									fontSize: 15,
									lineHeight: 20,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{formatPrice(training.price_cents)}
							</Text>
						) : null}
						{funding.map((f) => (
							<View
								key={f.code}
								style={{
									paddingHorizontal: 6,
									paddingVertical: 2,
									borderRadius: 6,
									backgroundColor: palette.info20,
								}}>
								<Text
									style={{
										fontSize: 11,
										lineHeight: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.info,
									}}>
									{f.badge}
								</Text>
							</View>
						))}
					</View>
				) : null}
			</View>
		</PressableScale>
	);
}
