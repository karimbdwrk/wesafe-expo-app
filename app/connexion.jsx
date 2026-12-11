import React from "react";
import {
	View,
	ScrollView,
	ActivityIndicator,
	useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import {
	Shield,
	Briefcase,
	FileCheck,
	GraduationCap,
} from "lucide-react-native";

import PressableScale from "@/components/PressableScale";
import { PrimaryButton } from "@/components/FormKit";
import { Wordmark } from "@/components/AuthKit";
import { Text } from "@/components/ui/text";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import LogoTitle from "@/assets/icons/Logo";
import Colors from "@/constants/Colors";

const FEATURES = [
	{
		icon: Briefcase,
		title: "Missions en quelques clics",
		subtitle: "Trouvez une offre et postulez sans paperasse",
	},
	{
		icon: GraduationCap,
		title: "Formations près de chez vous",
		subtitle: "APS, SSIAP, SST… réservez votre session",
	},
	{
		icon: Shield,
		title: "Profils vérifiés",
		subtitle: "Cartes CNAPS, diplômes et centres contrôlés",
	},
	{
		icon: FileCheck,
		title: "Contrats signés en ligne",
		subtitle: "Génération et signature électronique dans l'app",
	},
];

/** Ligne d'avantage : pastille d'icône, titre et explication. */
const FeatureRow = ({
	palette,
	icon: IconCmp,
	title,
	subtitle,
	compact,
	last,
}) => (
	<View>
		<View
			accessible
			accessibilityLabel={`${title}. ${subtitle}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 10,
			}}>
			<View
				style={{
					width: 36,
					height: 36,
					borderRadius: 10,
					backgroundColor: palette.tint20,
					alignItems: "center",
					justifyContent: "center",
				}}>
				<IconCmp size={18} color={palette.tint} />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{!compact && (
					<Text
						style={{
							fontSize: 14,
							lineHeight: 19,
							color: palette.muted,
						}}>
						{subtitle}
					</Text>
				)}
			</View>
		</View>
		{!last && (
			<View
				style={{
					height: 1,
					marginLeft: 64,
					backgroundColor: palette.border,
				}}
			/>
		)}
	</View>
);

export default function Connexion() {
	const router = useRouter();
	const { loading: authLoading } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();
	const fadeIn = reduceMotion ? undefined : FadeIn.duration(400);
	const fadeInLater = (delay) =>
		reduceMotion ? undefined : FadeIn.duration(400).delay(delay);
	// Petits écrans (iPhone SE, mini…) : tout doit tenir sans défiler,
	// boutons compris → logo plus petit et avantages sans sous-titre.
	const { height } = useWindowDimensions();
	const compact = height < 820;

	if (authLoading) {
		return (
			<View
				style={{
					flex: 1,
					justifyContent: "center",
					alignItems: "center",
					backgroundColor: palette.background,
				}}>
				<View style={{ marginBottom: 32 }}>
					<LogoTitle
						colorScheme={isDark ? "dark" : "light"}
						size={120}
					/>
				</View>
				<ActivityIndicator size='large' color={palette.tint} />
			</View>
		);
	}

	return (
		<SafeAreaView
			edges={["top", "bottom"]}
			style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					justifyContent: "center",
					paddingHorizontal: 20,
					paddingTop: compact ? 12 : 8,
					paddingBottom: 12,
				}}
				showsVerticalScrollIndicator={false}>
				{/* Marque + promesse */}
				<Animated.View
					entering={fadeIn}
					style={{
						alignItems: "center",
						paddingBottom: 20,
					}}>
					<LogoTitle
						colorScheme={isDark ? "dark" : "light"}
						size={compact ? 56 : 60}
					/>
					<View style={{ marginTop: compact ? 12 : 16 }}>
						<Wordmark
							palette={palette}
							width={compact ? 112 : 128}
						/>
					</View>
					<Text
						accessibilityRole='header'
						style={{
							marginTop: 16,
							fontSize: compact ? 26 : 30,
							lineHeight: compact ? 30 : 34,
							letterSpacing: compact ? -0.5 : -0.6,
							fontFamily: "Inter_700Bold",
							color: palette.text,
							textAlign: "center",
						}}>
						Emploi et formation{"\n"}en sécurité privée
					</Text>
					<Text
						style={{
							marginTop: 8,
							fontSize: 16,
							lineHeight: 23,
							color: palette.muted,
							textAlign: "center",
						}}>
						Agents, entreprises et centres{"\n"}de formation réunis
						au même endroit.
					</Text>
				</Animated.View>

				{/* Avantages */}
				<Animated.View
					entering={fadeInLater(80)}
					style={{
						backgroundColor: palette.cardBackground,
						borderRadius: 12,
						borderWidth: 1,
						borderColor: palette.border,
						overflow: "hidden",
					}}>
					{FEATURES.map((f, i) => (
						<FeatureRow
							key={f.title}
							palette={palette}
							icon={f.icon}
							title={f.title}
							subtitle={f.subtitle}
							compact={compact}
							last={i === FEATURES.length - 1}
						/>
					))}
				</Animated.View>

				{/* Actions : juste sous les avantages, dans la zone du pouce,
				    au lieu d'être repoussées tout en bas de l'écran */}
				<Animated.View
					entering={fadeInLater(160)}
					style={{ gap: 12, marginTop: compact ? 20 : 24 }}>
					<PrimaryButton
						palette={palette}
						label='Se connecter'
						onPress={() => router.push("/signin")}
					/>
					<PressableScale
						onPress={() => router.push("/signup")}
						accessibilityRole='button'
						style={{
							height: 52,
							borderRadius: 12,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.muted20,
						}}>
						<Text
							style={{
								fontSize: 17,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							Créer un compte
						</Text>
					</PressableScale>
					<Text
						style={{
							marginTop: 4,
							fontSize: 12,
							lineHeight: 16,
							letterSpacing: 0.1,
							color: palette.muted,
							textAlign: "center",
						}}>
						En continuant, vous acceptez nos conditions
						d'utilisation.
					</Text>
				</Animated.View>
			</ScrollView>
		</SafeAreaView>
	);
}
