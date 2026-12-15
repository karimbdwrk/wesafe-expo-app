import React, { useState, useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
} from "react-native-reanimated";
import PressableScale from "@/components/PressableScale";
import { useRouter, useIsFocused } from "expo-router";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import VerifiedBadge from "@/components/VerifiedBadge";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { toast } from "sonner-native";

import {
	Avatar,
	AvatarImage,
	AvatarFallbackText,
} from "@/components/ui/avatar";
import { Text } from "@/components/ui/text";

import {
	MapPin,
	Bookmark,
	BookmarkCheck,
	Calendar,
	Zap,
	Sparkles,
} from "lucide-react-native";
import { CATEGORY, getCategoryLabel } from "@/constants/categories";
import { formatSalary } from "@/constants/salary";

const JobCard = ({
	id,
	title,
	category,
	company_id,
	company_name,
	city,
	postcode,
	department,
	isArchived,
	isLastMinute,
	logo,
	contract_type,
	working_time,
	salary_hourly,
	salary_amount,
	salary_min,
	salary_max,
	salary_type,
	salary_monthly_fixed,
	salary_monthly_min,
	salary_monthly_max,
	salary_annual_fixed,
	salary_annual_min,
	salary_annual_max,
	vacations,
	date_mode,
	start_date_asap,
	start_date,
	end_date,
	sponsorship_date,
	subscription_plan,
	// Appelé après l'ajout ou le retrait du favori (ex. retirer la carte de la liste des favoris)
	onWishlistChange,
}) => {
	const router = useRouter();
	const { isDark } = useTheme();
	const { user, role } = useAuth();
	const { toggleWishlistJob, isJobInWishlist } = useDataContext();
	const isFocused = useIsFocused();
	const [isInWishlist, setIsInWishlist] = useState(false);

	const parsedVacations = React.useMemo(() => {
		if (!vacations) return [];
		try {
			const arr =
				typeof vacations === "string"
					? JSON.parse(vacations)
					: vacations;
			return Array.isArray(arr) ? arr : [];
		} catch {
			return [];
		}
	}, [vacations]);

	const formatVacDate = (dateStr) => {
		if (!dateStr) return "";
		const d = new Date(dateStr + "T00:00:00");
		return d.toLocaleDateString("fr-FR", {
			weekday: "short",
			day: "2-digit",
			month: "short",
		});
	};
	const reduceMotion = useReducedMotion();
	const bookmarkScale = useSharedValue(1);
	const bookmarkStyle = useAnimatedStyle(() => ({
		transform: [{ scale: bookmarkScale.value }],
	}));

	useEffect(() => {
		const checkWishlist = async () => {
			if (user?.id && id) {
				const inWishlist = await isJobInWishlist(id, user.id);
				setIsInWishlist(inWishlist);
			}
		};
		checkWishlist();
	}, [id, user?.id, isFocused]);

	// Favori : retour immédiat (optimiste) + petit rebond de l'icône, puis synchro serveur
	const handleToggleWishlist = async (e) => {
		e?.stopPropagation?.();
		const optimistic = !isInWishlist;
		setIsInWishlist(optimistic);
		if (!reduceMotion) {
			bookmarkScale.value = withSequence(
				withSpring(1.25, { duration: 160, dampingRatio: 1 }),
				withSpring(1, { duration: 300, dampingRatio: 0.7 }),
			);
		}
		try {
			const isNowInWishlist = await toggleWishlistJob(id, user.id);
			setIsInWishlist(isNowInWishlist);
			onWishlistChange?.(id, isNowInWishlist);
			toast.success(
				isNowInWishlist ? "Ajouté aux favoris" : "Retiré des favoris",
				{
					description: isNowInWishlist
						? "Cette offre a été ajoutée à votre liste de favoris"
						: "Cette offre a été retirée de votre liste de favoris",
					duration: 2000,
				},
			);
		} catch (err) {
			console.error("Erreur favori :", err);
			setIsInWishlist(!optimistic);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const categoryShort =
		CATEGORY.find(
			(c) =>
				c.id === category || c.acronym === category || c.name === category,
		)?.acronym ?? getCategoryLabel(category);
	const isSponsored =
		!!sponsorship_date && new Date(sponsorship_date) >= new Date();
	const salaryLabel =
		salary_type || salary_hourly
			? formatSalary({
					salary_type: salary_type || "hourly",
					salary_hourly,
					salary_monthly_fixed,
					salary_annual_fixed,
					salary_monthly_min,
					salary_monthly_max,
					salary_annual_min,
					salary_annual_max,
				})
			: null;
	const hasSalary = !!salaryLabel && salaryLabel !== "Non spécifié";

	// Date affichée en pied de carte (mêmes règles qu'avant)
	let dateLabel = null;
	let extraDates = 0;
	if (parsedVacations.length > 0) {
		const first = parsedVacations[0];
		dateLabel =
			formatVacDate(first.date) +
			(first.start_time && first.end_time
				? ` · ${first.start_time}–${first.end_time}`
				: "");
		extraDates = parsedVacations.length - 1;
	} else if (
		contract_type?.toLowerCase() === "cdi" ||
		contract_type?.toLowerCase() === "cdd"
	) {
		if (start_date_asap) dateLabel = "Dès que possible";
		else if (start_date)
			dateLabel =
				formatVacDate(start_date) +
				(contract_type?.toLowerCase() === "cdd" && end_date
					? ` → ${formatVacDate(end_date)}`
					: "");
	}

	// « cdi » → « CDI », « interim » → « Interim » (affichage uniquement)
	const contractLabel = contract_type
		? contract_type.length <= 4
			? contract_type.toUpperCase()
			: contract_type.charAt(0).toUpperCase() + contract_type.slice(1)
		: null;

	const metaTags = [
		categoryShort,
		contractLabel,
		working_time
			? working_time.toLowerCase().includes("part")
				? "Temps partiel"
				: "Temps plein"
			: null,
	].filter(Boolean);

	const statusChips = [
		isLastMinute && { key: "lm", label: "Last Minute", icon: Zap, accent: "warning" },
		isSponsored && { key: "sp", label: "Sponsorisée", icon: Sparkles, accent: "tint" },
		isArchived && { key: "ar", label: "Archivée", icon: null, accent: "danger" },
	].filter(Boolean);

	const showFooter = hasSalary || salaryLabel || dateLabel;

	return (
		<PressableScale
			onPress={() =>
				router.push({
					pathname: "/job",
					params: { id, title, company_id, category },
				})
			}
			pressedScale={0.98}
			accessibilityRole='button'
			accessibilityLabel={[
				title,
				company_name,
				city,
				isLastMinute ? "Last Minute" : null,
				hasSalary ? salaryLabel : null,
				dateLabel,
			]
				.filter(Boolean)
				.join(", ")}
			style={{
				backgroundColor: palette.cardBackground,
				borderRadius: 16,
				borderWidth: 1,
				borderColor: palette.border,
				padding: 16,
				marginBottom: 5,
				gap: 12,
			}}>
			{/* Titre + favori */}
			<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
				<Text
					numberOfLines={2}
					style={{
						flex: 1,
						fontSize: 17,
						lineHeight: 22,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
					}}>
					{title}
				</Text>
				{role !== "pro" && (
					<Pressable
						onPress={handleToggleWishlist}
						hitSlop={12}
						accessibilityRole='button'
						accessibilityState={{ selected: isInWishlist }}
						accessibilityLabel={
							isInWishlist ? "Retirer des favoris" : "Ajouter aux favoris"
						}
						style={{ marginTop: -2, marginRight: -4, padding: 4 }}>
						<Animated.View style={bookmarkStyle}>
							{isInWishlist ? (
								<BookmarkCheck
									size={22}
									color={palette.tint}
									fill={palette.tint20}
								/>
							) : (
								<Bookmark size={22} color={palette.muted} />
							)}
						</Animated.View>
					</Pressable>
				)}
			</View>

			{/* Entreprise + lieu */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				<Avatar size='sm'>
					<AvatarFallbackText>{company_name || "Entreprise"}</AvatarFallbackText>
					{logo && <AvatarImage source={{ uri: logo }} />}
				</Avatar>
				<View style={{ flex: 1 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
						<Text
							numberOfLines={1}
							style={{
								flexShrink: 1,
								fontSize: 15,
								lineHeight: 20,
								fontFamily: "Inter_500Medium",
								color: palette.text,
							}}>
							{company_name || "Entreprise"}
						</Text>
						<VerifiedBadge palette={palette} plan={subscription_plan} />
					</View>
					{city && (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
							<MapPin size={12} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{city}
								{postcode ? ` (${postcode})` : ""}
							</Text>
						</View>
					)}
				</View>
			</View>

			{/* Statuts (Last Minute, sponsorisée, archivée) */}
			{statusChips.length > 0 && (
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					{statusChips.map((chip) => {
						const ChipIcon = chip.icon;
						return (
							<View
								key={chip.key}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 4,
									paddingHorizontal: 8,
									paddingVertical: 3,
									borderRadius: 999,
									backgroundColor: palette[`${chip.accent}20`],
								}}>
								{ChipIcon && (
									<ChipIcon size={12} color={palette[chip.accent]} />
								)}
								<Text
									style={{
										fontSize: 12,
										lineHeight: 16,
										letterSpacing: 0.1,
										fontFamily: "Inter_600SemiBold",
										color: palette[chip.accent],
									}}>
									{chip.label}
								</Text>
							</View>
						);
					})}
				</View>
			)}

			{/* Infos du poste : un seul style neutre */}
			{metaTags.length > 0 && (
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					{metaTags.map((tag) => (
						<View
							key={tag}
							style={{
								paddingHorizontal: 8,
								paddingVertical: 4,
								borderRadius: 6,
								backgroundColor: palette.muted20,
							}}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 16,
									fontFamily: "Inter_500Medium",
									color: palette.text,
								}}>
								{tag}
							</Text>
						</View>
					))}
				</View>
			)}

			{/* Pied : salaire + date */}
			{showFooter && (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
						paddingTop: 12,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					{salaryLabel ? (
						<Text
							numberOfLines={1}
							style={{
								flexShrink: 1,
								fontSize: hasSalary ? 16 : 14,
								lineHeight: 20,
								fontFamily: hasSalary ? "Inter_700Bold" : "Inter_400Regular",
								color: hasSalary ? palette.text : palette.muted,
							}}>
							{hasSalary ? salaryLabel : "Salaire non précisé"}
						</Text>
					) : (
						<View />
					)}
					{dateLabel && (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 4,
								flexShrink: 1,
							}}>
							<Calendar size={13} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{dateLabel}
								{extraDates > 0
									? `  +${extraDates} date${extraDates > 1 ? "s" : ""}`
									: ""}
							</Text>
						</View>
					)}
				</View>
			)}
		</PressableScale>
	);
};

export default JobCard;
