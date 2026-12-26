/*
 * Briques communes des pages publiques d'une entreprise (companyprofile) et
 * d'un centre de formation (centerprofile) : en-tête (logo, nom, badge
 * vérifié, ville), présentation, titre de section et états vides.
 */
import React, { useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import VerifiedBadge from "@/components/VerifiedBadge";

/** Logo carré arrondi, ou initiale sur fond teinté. */
const Logo = ({ palette, uri, name }) => (
	<View
		style={{
			width: 72,
			height: 72,
			borderRadius: 18,
			borderCurve: "continuous",
			overflow: "hidden",
			backgroundColor: palette.tint20 ?? palette.muted20,
			borderWidth: 1,
			borderColor: palette.border,
			alignItems: "center",
			justifyContent: "center",
		}}>
		{uri ? (
			<Image
				source={{ uri }}
				style={{ width: "100%", height: "100%" }}
				resizeMode='cover'
				accessible={false}
			/>
		) : (
			<Text
				style={{
					fontSize: 28,
					lineHeight: 34,
					fontFamily: "Inter_700Bold",
					color: palette.tint,
				}}>
				{name?.[0]?.toUpperCase() || "?"}
			</Text>
		)}
	</View>
);

export const OrganizationHeader = ({ palette, name, logoUrl, verified, kind, place }) => (
	<View style={{ alignItems: "center", gap: 12, paddingTop: 8 }}>
		<Logo palette={palette} uri={logoUrl} name={name} />
		<View style={{ alignItems: "center", gap: 4 }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					paddingHorizontal: 16,
				}}>
				<Text
					accessibilityRole='header'
					style={{
						flexShrink: 1,
						fontSize: 26,
						lineHeight: 32,
						letterSpacing: -0.5,
						fontFamily: "Inter_700Bold",
						color: palette.text,
						textAlign: "center",
					}}>
					{name}
				</Text>
				<VerifiedBadge
					palette={palette}
					verified={verified}
					kind={/centre/i.test(kind ?? "") ? "center" : "company"}
					size={18}
				/>
			</View>
			<Text
				style={{
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
					textAlign: "center",
				}}>
				{[kind, place].filter(Boolean).join(" · ")}
			</Text>
		</View>
	</View>
);

/** Présentation repliée à 5 lignes, « Lire la suite » si elle est plus longue. */
export const AboutCard = ({ palette, text }) => {
	const [expanded, setExpanded] = useState(false);
	const [long, setLong] = useState(false);
	if (!text?.trim()) return null;
	return (
		<View
			style={{
				borderRadius: 12,
				borderCurve: "continuous",
				backgroundColor: palette.cardBackground,
				borderWidth: 1,
				borderColor: palette.border,
				padding: 16,
				gap: 8,
			}}>
			<Text
				numberOfLines={expanded ? undefined : 5}
				onTextLayout={(e) => {
					if (!expanded && e.nativeEvent.lines.length >= 5) setLong(true);
				}}
				style={{ fontSize: 15, lineHeight: 22, color: palette.text }}>
				{text.trim()}
			</Text>
			{long ? (
				<PressableScale
					onPress={() => setExpanded((v) => !v)}
					hitSlop={8}
					accessibilityRole='button'
					accessibilityState={{ expanded }}
					style={{ alignSelf: "flex-start" }}>
					<Text
						style={{
							fontSize: 15,
							lineHeight: 21,
							fontFamily: "Inter_600SemiBold",
							color: palette.tint,
						}}>
						{expanded ? "Réduire" : "Lire la suite"}
					</Text>
				</PressableScale>
			) : null}
		</View>
	);
};

/** Titre de section avec compteur facultatif. */
export const SectionTitle = ({ palette, title, count }) => (
	<Text
		accessibilityRole='header'
		style={{
			fontSize: 20,
			lineHeight: 25,
			letterSpacing: -0.2,
			fontFamily: "Inter_600SemiBold",
			color: palette.text,
		}}>
		{title}
		{count ? (
			<Text style={{ fontSize: 20, lineHeight: 25, color: palette.muted }}>
				{"  "}
				{count}
			</Text>
		) : null}
	</Text>
);

/** Message centré (liste vide, page indisponible). */
export const EmptyNote = ({ palette, children }) => (
	<View
		style={{
			paddingVertical: 24,
			paddingHorizontal: 16,
			borderRadius: 12,
			borderCurve: "continuous",
			backgroundColor: palette.muted20,
		}}>
		<Text
			style={{
				fontSize: 15,
				lineHeight: 21,
				color: palette.muted,
				textAlign: "center",
			}}>
			{children}
		</Text>
	</View>
);

export const CenteredState = ({ palette, loading, message }) => (
	<View
		style={{
			flex: 1,
			alignItems: "center",
			justifyContent: "center",
			padding: 32,
			backgroundColor: palette.background,
		}}>
		{loading ? (
			<ActivityIndicator color={palette.tint} />
		) : (
			<Text
				style={{
					fontSize: 15,
					lineHeight: 21,
					color: palette.muted,
					textAlign: "center",
				}}>
				{message}
			</Text>
		)}
	</View>
);
