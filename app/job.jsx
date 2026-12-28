import React, { useState, useEffect, useCallback } from "react";
import {
	useLocalSearchParams,
	useFocusEffect,
	Stack,
	useNavigation,
	useRouter,
} from "expo-router";
import { toast } from "sonner-native";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	Avatar,
	AvatarImage,
	AvatarFallbackText,
} from "@/components/ui/avatar";
import { Text } from "@/components/ui/text";
import { Modal, ModalBackdrop, ModalContent } from "@/components/ui/modal";

import { useAuth } from "@/context/AuthContext";
import { openCheckout, reloadAfterPayment } from "@/utils/openCheckout";
import SponsorSheet from "@/components/SponsorSheet";
import { useDataContext } from "@/context/DataContext";
import {
	TOGGLE_WISHLIST_JOB,
	ARCHIVE_JOB,
	UNARCHIVE_JOB,
} from "@/utils/activityEvents";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import ConfirmDialog from "@/components/ConfirmDialog";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";

import {
	Bookmark,
	BookmarkCheck,
	Check,
	MapPin,
	Sparkles,
	BadgeEuro,
	FileText,
	Clock,
	Sun,
	ChevronDown,
	ChevronRight,
	CheckCircle,
	Zap,
	AlertTriangle,
	ShieldCheck,
	Archive,
	ArchiveRestore,
} from "lucide-react-native";

// Tableau des catégories métiers
import { getCategoryLabel } from "@/constants/categories";
import { canApplyToJobs } from "@/utils/profileCompletion";
import { formatSalary } from "@/constants/salary";
import { confirmWithBiometrics } from "@/utils/sensitiveUnlock";

// Libellé + couleur d'accent (clé de token) des statuts de candidature
const APPLICATION_STATUS = {
	applied: { label: "Candidature envoyée", accent: "info" },
	selected: { label: "Sélectionné", accent: "tint" },
	contract_sent: { label: "Contrat envoyé", accent: "warning" },
	contract_signed_candidate: {
		label: "Contrat signé (candidat)",
		accent: "warning",
	},
	contract_signed_pro: { label: "Contrat finalisé", accent: "success" },
	rejected: { label: "Refusé", accent: "danger" },
};

const mapWorkTime = (value) => {
	if (value === "fulltime") return "Temps plein";
	if (value === "parttime") return "Temps partiel";
	return value;
};

const mapWorkSchedule = (value) => {
	if (value === "daily") return "Jour";
	if (value === "nightly") return "Nuit";
	if (value === "variable") return "Variable";
	return value;
};

const mapWorkHoursType = (value) => {
	if (value === "weekly") return "semaine";
	if (value === "daily") return "jour";
	return value;
};

const JobScreen = () => {
	const { id, title, company_id, category } = useLocalSearchParams();
	const { user, role, userProfile, accessToken, refreshToken } = useAuth();
	const { isDark } = useTheme();
	const profileToast = useToast();
	const navigation = useNavigation();
	const {
		toggleWishlistJob,
		getWishlistJobs,
		isJobInWishlist,
		isJobApplied,
		applyToJob,
		setJobArchived,
		isJobArchived,
		getById,
		getAll,
		createNotification,
		trackActivity,
	} = useDataContext();

	const [isLoading, setIsLoading] = useState(true);

	// Fonctions helper pour parser et mapper les données
	const parseJsonField = (field) => {
		if (!field) return [];
		try {
			return JSON.parse(field);
		} catch (e) {
			return [];
		}
	};

	const mapWorkTime = (value) => {
		if (value === "fulltime") return "Temps plein";
		if (value === "parttime") return "Temps partiel";
		return value;
	};

	const mapWorkSchedule = (value) => {
		if (value === "daily") return "Jour";
		if (value === "nightly") return "Nuit";
		if (value === "variable") return "Variable";
		return value;
	};

	const mapWorkHoursType = (value) => {
		if (value === "weekly") return "semaine";
		if (value === "daily") return "jour";
		return value;
	};

	const mapContractType = (value) => {
		if (value === "cdi") return "CDI";
		if (value === "cdd") return "CDD";
		return value;
	};

	const parseVacations = (field) => {
		if (!field) return [];
		if (Array.isArray(field)) return field;
		try {
			return JSON.parse(field);
		} catch {
			return [];
		}
	};

	const formatVacationDate = (date) => {
		if (!date) return "";
		return new Date(date).toLocaleDateString("fr-FR");
	};

	const router = useRouter();
	const scrollViewRef = React.useRef(null);

	const [job, setJob] = useState(null);
	const [isInWishlist, setIsInWishlist] = useState(false);
	const [isApplied, setIsApplied] = useState(false);
	const [isArchived, setIsArchived] = useState(false);
	const [showArchiveDialog, setShowArchiveDialog] = useState(false);
	const [showRepublishDialog, setShowRepublishDialog] = useState(false);
	// Offre archivée (jobs.status) : plus de candidature possible
	const jobArchived = job?.status === "archived";
	const [showApplyModal, setShowApplyModal] = useState(false);
	const [wishlistCount, setWishlistCount] = useState(0);

	// useEffect(() => {
	// 	console.warn("user data :", user);
	// 	console.warn("job is applied ?", isApplied);
	// }, [isApplied, user]);

	// silent : relecture sans squelette (après un paiement)
	const loadJob = async (silent = false) => {
		if (!silent) setIsLoading(true);
		const data = await getById(
			"jobs",
			id,
			`*, companies(name, email, logo_url, description, subscription_status, company_status), applications(id, candidate_id, current_status, profiles(firstname, lastname, avatar_url))`,
		);
		console.log("Fetched job data:", data);
		setJob(data);
		const { totalCount } = await getAll(
			"wishlists",
			"wish_id",
			`&job_id=eq.${id}`,
			1,
			1,
		);
		setWishlistCount(totalCount || 0);
		setIsLoading(false);
	};

	useEffect(() => {
		if (job?.title) {
			navigation.setOptions({
				headerTitle: job.title,
			});
		}
	}, [job?.title, navigation]);

	useFocusEffect(
		useCallback(() => {
			if (id) {
				loadJob();
				trackActivity("view_job");
			}
		}, []),
	);

	const handleToggle = async () => {
		const isNowInWishlist = await toggleWishlistJob(id, user.id);
		trackActivity(TOGGLE_WISHLIST_JOB, { job_id: id });
		setIsInWishlist(isNowInWishlist);
		toast.success(
			isNowInWishlist ? "Ajouté aux favoris" : "Retiré des favoris",
			{
				description: isNowInWishlist
					? "Cette offre a été ajoutée à votre liste de favoris"
					: "Cette offre a été retirée de votre liste de favoris",
				duration: 2000,
			},
		);
	};

	const applyingRef = React.useRef(false);
	const confirmApply = async () => {
		if (applyingRef.current) return;
		applyingRef.current = true;
		try {
			// Candidature confirmée par Face ID / empreinte / code du téléphone
			if (!(await confirmWithBiometrics("Confirmer votre candidature"))) return;
			await sendApplication();
		} finally {
			applyingRef.current = false;
		}
	};

	const sendApplication = async () => {
		let isNowApplied;
		try {
			isNowApplied = await applyToJob(
				user.id,
				id,
				job?.company_id ?? company_id,
				job.companies.name,
				job.companies.email,
				job.title,
				`${userProfile.firstname} ${userProfile.lastname}`,
				userProfile.email,
			);
		} catch (err) {
			// Refus de la base (offre archivée entre-temps, profil débutant…) :
			// on affiche le message renvoyé, sinon un message générique
			setShowApplyModal(false);
			toast.error("Candidature impossible", {
				description:
					err?.response?.data?.message ||
					"Une erreur est survenue. Réessayez dans un instant.",
			});
			if (err?.response?.data?.message?.includes("plus disponible")) {
				setJob((prev) => (prev ? { ...prev, status: "archived" } : prev));
			}
			return;
		}
		trackActivity("apply_job");

		setIsApplied(
			Array.isArray(isNowApplied)
				? isNowApplied.length > 0
				: Boolean(isNowApplied),
		);
		setShowApplyModal(false);
		profileToast.show({
			placement: "top",
			render: ({ id: toastId }) => (
				<CustomToast
					id={toastId}
					icon={CheckCircle}
					color={isDark ? Colors.dark.success : Colors.light.success}
					title='Candidature envoyée'
					description="Vous recevrez une notification sur l'avancement de votre candidature."
				/>
			),
		});
		await createNotification({
			recipientId: job?.company_id ?? company_id,
			actorId: user.id,
			type: "application_submitted",
			title: "Candidature soumise",
			body: "Un candidat vient de postuler à votre offre d'emploi.",
			entityType: "application",
			entityId: isNowApplied[0].id,
		});
	};

	const handleApply = () => {
		// Offre archivée : plus de candidature possible
		if (jobArchived) return;
		// Débutant : pas de candidature sans carte professionnelle (bloqué aussi en base)
		if (role === "candidat" && !canApplyToJobs(userProfile)) {
			Alert.alert(
				"Carte professionnelle requise",
				"Pour postuler, il faut une carte professionnelle CNAPS. Formez-vous avec un centre partenaire, puis ajoutez votre carte dans vos documents professionnels.",
				[
					{ text: "Plus tard", style: "cancel" },
					{
						text: "Mes documents",
						onPress: () => router.push("/prodocs"),
					},
					{
						text: "Voir les formations",
						onPress: () => router.navigate("/tabs/(tabs)/tab4"),
					},
				],
			);
			return;
		}
		if (role === "candidat" && userProfile?.profile_status !== "verified") {
			profileToast.show({
				placement: "top",
				render: ({ id: toastId }) => (
					<CustomToast
						id={toastId}
						icon={AlertTriangle}
						color={isDark ? Colors.dark.warning : Colors.light.warning}
						title='Profil non vérifié'
						description='Votre profil doit être vérifié pour pouvoir postuler à une offre.'
					/>
				),
			});
			return;
		}
		setShowApplyModal(true);
	};

	// Archive ou remet en ligne l'offre (jobs.status), puis met l'écran à jour
	const updateArchived = async (archived) => {
		try {
			const done = await setJobArchived(id, archived);
			if (!done) throw new Error("Offre introuvable");
			trackActivity(archived ? ARCHIVE_JOB : UNARCHIVE_JOB, { job_id: id });
			setIsArchived(archived);
			setJob((prev) =>
				prev ? { ...prev, status: archived ? "archived" : "published" } : prev,
			);
			toast.success(archived ? "Offre archivée" : "Offre remise en ligne", {
				description: archived
					? "Elle n'est plus visible par les candidats."
					: "Elle est de nouveau visible et ouverte aux candidatures.",
			});
		} catch (err) {
			// Refus de la base (quota atteint, Last Minute sans crédit ou date passée)
			const data = err?.response?.data;
			toast.error("Action impossible", {
				description:
					data?.code === "P0001" && data?.message
						? data.message
						: "Une erreur est survenue. Réessayez dans un instant.",
			});
		}
	};

	const handleArchive = () => setShowArchiveDialog(true);

	const confirmArchive = async () => {
		setShowArchiveDialog(false);
		await updateArchived(true);
	};

	// Remise en ligne = nouvelle publication (quota, crédit Last Minute : règles en base)
	const handleRepublish = () => setShowRepublishDialog(true);

	const confirmRepublish = async () => {
		setShowRepublishDialog(false);
		await updateArchived(false);
	};

	const checkWishlist = async () => {
		const inWishlist = await isJobInWishlist(id, user.id);
		setIsInWishlist(inWishlist);
	};

	const checkApplication = async () => {
		const applied = await isJobApplied(user.id, id);
		setIsApplied(
			Array.isArray(applied) ? applied.length > 0 : Boolean(applied),
		);
	};

	const checkArchive = async () => {
		const archived = await isJobArchived(id);
		setIsArchived(Boolean(archived));
	};

	useFocusEffect(
		useCallback(() => {
			checkWishlist();
		}, []),
	);

	useFocusEffect(
		useCallback(() => {
			checkApplication();
			checkArchive();
		}, [user, id]),
	);

	const insets = useSafeAreaInsets();
	const palette = isDark ? Colors.dark : Colors.light;
	const [companyExpanded, setCompanyExpanded] = useState(false);

	const isOwner = role === "pro" && user?.id === (job?.company_id ?? company_id);
	const isSponsored =
		job?.sponsorship_date && new Date(job.sponsorship_date) >= new Date();

	// Sponsoring : durée choisie dans une feuille, paiement dans une feuille de l'app
	const [showSponsor, setShowSponsor] = useState(false);
	const [sponsorPaying, setSponsorPaying] = useState(false);
	const sponsor = async (duration) => {
		setShowSponsor(false);
		if (sponsorPaying || !job?.id) return;
		setSponsorPaying(true);
		// Laisser la feuille se fermer avant d'ouvrir le paiement (iOS)
		await new Promise((resolve) => setTimeout(resolve, 350));
		const result = await openCheckout({
			accessToken,
			refreshToken,
			params: { achat: "sponsoring", offre: job.id, duree: duration },
		});
		setSponsorPaying(false);
		if (result !== "paid") return;
		toast.success("Paiement confirmé", {
			description: "Votre offre passe en tête des résultats.",
		});
		reloadAfterPayment(() => loadJob(true));
	};
	const isVerifiedCompany =
		job?.companies?.subscription_status === "standard_plus" ||
		job?.companies?.subscription_status === "premium";

	// --- Styles partagés ---
	const cardStyle = {
		backgroundColor: palette.cardBackground,
		borderRadius: 12,
		borderWidth: 1,
		borderColor: palette.border,
		overflow: "hidden",
	};
	const sectionTitleStyle = {
		fontSize: 20,
		lineHeight: 24,
		letterSpacing: -0.2,
		fontFamily: "Inter_600SemiBold",
		color: palette.text,
		marginBottom: 12,
	};
	const groupLabelStyle = {
		fontSize: 13,
		lineHeight: 18,
		letterSpacing: 0.2,
		fontFamily: "Inter_600SemiBold",
		color: palette.muted,
		textTransform: "uppercase",
	};
	const bodyStyle = {
		fontSize: 16,
		lineHeight: 24,
		color: palette.textSecondary,
	};
	const hairline = (inset = 16) => (
		<View
			style={{
				height: 1,
				marginLeft: inset,
				backgroundColor: palette.border,
			}}
		/>
	);

	const StatusChip = ({ icon: IconCmp, label, accent }) => (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 4,
				paddingHorizontal: 8,
				paddingVertical: 4,
				borderRadius: 20,
				backgroundColor: palette[`${accent}20`],
			}}>
			{IconCmp && <IconCmp size={12} color={palette[accent]} />}
			<Text
				style={{
					fontSize: 12,
					lineHeight: 16,
					fontFamily: "Inter_600SemiBold",
					color: palette[accent],
				}}>
				{label}
			</Text>
		</View>
	);

	const Tag = ({ children }) => (
		<View
			style={{
				paddingHorizontal: 10,
				paddingVertical: 6,
				borderRadius: 8,
				backgroundColor: palette.muted20,
			}}>
			<Text
				style={{
					fontSize: 14,
					lineHeight: 18,
					fontFamily: "Inter_500Medium",
					color: palette.text,
				}}>
				{children}
			</Text>
		</View>
	);

	// Ligne « libellé → valeur » d'une liste groupée
	const InfoRow = ({ label, children, last }) => (
		<View>
			<View
				style={{
					flexDirection: "row",
					justifyContent: "space-between",
					alignItems: "flex-start",
					gap: 16,
					paddingHorizontal: 16,
					paddingVertical: 14,
				}}>
				<Text style={{ fontSize: 15, lineHeight: 20, color: palette.muted }}>
					{label}
				</Text>
				<View style={{ flex: 1, alignItems: "flex-end", gap: 4 }}>
					{children}
				</View>
			</View>
			{!last && hairline()}
		</View>
	);
	const InfoValue = ({ children }) => (
		<Text
			style={{
				fontSize: 15,
				lineHeight: 20,
				fontFamily: "Inter_500Medium",
				color: palette.text,
				textAlign: "right",
			}}>
			{children}
		</Text>
	);

	// --- Données dérivées ---
	const missions = parseJsonField(job?.missions);
	const searchedProfile = parseJsonField(job?.searched_profile);
	const requirementGroups = [
		{ title: "Diplômes requis", items: parseJsonField(job?.diplomas_required) },
		{
			title: "Certifications requises",
			items: parseJsonField(job?.certifications_required),
		},
		{ title: "Permis requis", items: parseJsonField(job?.driving_licenses) },
		{ title: "Langues requises", items: parseJsonField(job?.languages) },
	].filter((g) => g.items.length > 0);
	const hasProfileSection =
		searchedProfile.length > 0 || requirementGroups.length > 0;

	const keyFacts = [
		{
			icon: FileText,
			label: "Contrat",
			value: mapContractType(job?.contract_type) || "Non spécifié",
		},
		{
			icon: Clock,
			label: "Temps",
			value: mapWorkTime(job?.work_time) || "Non spécifié",
		},
		{
			icon: BadgeEuro,
			label: "Salaire",
			value: job?.salary_type ? formatSalary(job) : "Non précisé",
		},
		{
			icon: Sun,
			label: "Horaires",
			value: mapWorkSchedule(job?.work_schedule) || "Non spécifié",
		},
	];

	const datesLabel = job?.start_date_asap
		? "Dès que possible"
		: [
				job?.start_date && new Date(job.start_date).toLocaleDateString("fr-FR"),
				job?.end_date && new Date(job.end_date).toLocaleDateString("fr-FR"),
			]
				.filter(Boolean)
				.join(" - ");
	const hoursLabel = [
		job?.start_time && job.start_time.slice(0, 5),
		job?.end_time && job.end_time.slice(0, 5),
	]
		.filter(Boolean)
		.join(" - ");
	const vacations = parseVacations(job?.vacations);
	const advantages = [
		job?.packed_lunch && "Panier repas",
		job?.accommodations && "Hébergement",
		...parseJsonField(job?.reimbursements),
	].filter(Boolean);

	const conditionRows = [
		job?.date_mode === "vacations" && vacations.length > 0
			? {
					key: "vacations",
					label: "Vacations",
					values: vacations.map(
						(v) =>
							`${formatVacationDate(v.date)}${
								v.start_time && v.end_time
									? ` · ${v.start_time} - ${v.end_time}`
									: ""
							}`,
					),
				}
			: datesLabel
				? { key: "dates", label: "Dates", values: [datesLabel] }
				: null,
		hoursLabel ? { key: "hours", label: "Heures", values: [hoursLabel] } : null,
		advantages.length > 0
			? { key: "advantages", label: "Avantages", values: advantages }
			: null,
	].filter(Boolean);

	const bottomBarHeight = 52 + 12 + Math.max(insets.bottom, 16);

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen options={{ headerShown: true }} />

			{isLoading ? (
				<ScrollView
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: 120,
						gap: 28,
					}}
					showsVerticalScrollIndicator={false}>
					<View style={{ gap: 12 }}>
						<Skeleton width={140} height={13} />
						<Skeleton width='85%' height={30} radius={8} />
						<View
							style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
							<Skeleton width={40} height={40} radius={20} />
							<View style={{ gap: 6 }}>
								<Skeleton width={130} height={14} />
								<Skeleton width={90} height={12} />
							</View>
						</View>
					</View>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
						{[1, 2, 3, 4].map((i) => (
							<Skeleton key={i} width='48.5%' height={68} radius={12} />
						))}
					</View>
					<View style={{ gap: 10 }}>
						<Skeleton width={180} height={20} />
						{[1, 0.94, 0.97, 0.8].map((w, i) => (
							<Skeleton key={i} width={`${w * 100}%`} height={14} />
						))}
					</View>
				</ScrollView>
			) : (
				<ScrollView
					ref={scrollViewRef}
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: role === "candidat" ? bottomBarHeight + 24 : 48,
					}}>
					<Animated.View entering={FadeIn.duration(200)} style={{ gap: 32 }}>
						{/* === En-tête de l'offre === */}
						<View style={{ gap: 16 }}>
							{(job?.isLastMinute || isSponsored || jobArchived) && (
								<View
									style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
									{job?.isLastMinute && (
										<StatusChip
											icon={Zap}
											label='Last Minute'
											accent='warning'
										/>
									)}
									{isSponsored && (
										<StatusChip
											icon={Sparkles}
											label='Sponsorisée'
											accent='tint'
										/>
									)}
									{jobArchived && (
										<StatusChip
											icon={Archive}
											label='Archivée'
											accent='danger'
										/>
									)}
								</View>
							)}

							<View
								style={{
									flexDirection: "row",
									alignItems: "flex-start",
									gap: 12,
								}}>
								<View style={{ flex: 1, gap: 6 }}>
									{job?.category ? (
										<Text
											style={{
												...groupLabelStyle,
												color: palette.tint,
											}}>
											{getCategoryLabel(job.category)}
										</Text>
									) : null}
									<Text
										accessibilityRole='header'
										style={{
											fontSize: 28,
											lineHeight: 32,
											letterSpacing: -0.6,
											fontFamily: "Inter_700Bold",
											color: palette.text,
										}}>
										{job?.title}
									</Text>
								</View>
								{role === "candidat" && (
									<PressableScale
										onPress={handleToggle}
										pressedScale={0.9}
										hitSlop={8}
										accessibilityRole='button'
										accessibilityState={{ selected: isInWishlist }}
										accessibilityLabel={
											isInWishlist
												? "Retirer des favoris"
												: "Ajouter aux favoris"
										}
										style={{
											width: 40,
											height: 40,
											borderRadius: 20,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: isInWishlist
												? palette.tint20
												: palette.muted20,
										}}>
										{isInWishlist ? (
											<BookmarkCheck size={20} color={palette.tint} />
										) : (
											<Bookmark size={20} color={palette.text} />
										)}
									</PressableScale>
								)}
							</View>

							<View
								style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
								<Avatar size='md'>
									<AvatarFallbackText>
										{job?.companies?.name || "Entreprise"}
									</AvatarFallbackText>
									{job?.companies?.logo_url && (
										<AvatarImage source={{ uri: job.companies.logo_url }} />
									)}
								</Avatar>
								<View style={{ flex: 1, gap: 2 }}>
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
												fontSize: 16,
												lineHeight: 22,
												fontFamily: "Inter_600SemiBold",
												color: palette.text,
											}}>
											{job?.companies?.name || "Entreprise"}
										</Text>
										{isVerifiedCompany && (
											<ShieldCheck size={15} color={palette.success} />
										)}
									</View>
									{job?.city ? (
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 4,
											}}>
											<MapPin size={13} color={palette.muted} />
											<Text
												style={{
													fontSize: 14,
													lineHeight: 20,
													color: palette.muted,
												}}>
												{job.city}
												{job?.postcode ? ` (${job.postcode})` : ""}
											</Text>
										</View>
									) : null}
								</View>
							</View>

							{/* Infos clés */}
							<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
								{keyFacts.map((fact) => (
									<View
										key={fact.label}
										accessible
										accessibilityLabel={`${fact.label} : ${fact.value}`}
										style={{
											width: "48.5%",
											flexGrow: 1,
											backgroundColor: palette.cardBackground,
											borderRadius: 12,
											borderWidth: 1,
											borderColor: palette.border,
											paddingHorizontal: 14,
											paddingVertical: 12,
											gap: 4,
										}}>
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 6,
											}}>
											<fact.icon size={14} color={palette.muted} />
											<Text
												style={{
													fontSize: 12,
													lineHeight: 16,
													letterSpacing: 0.2,
													fontFamily: "Inter_500Medium",
													color: palette.muted,
												}}>
												{fact.label}
											</Text>
										</View>
										<Text
											numberOfLines={2}
											style={{
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_600SemiBold",
												color: palette.text,
											}}>
											{fact.value}
										</Text>
									</View>
								))}
							</View>

							{wishlistCount > 0 && (
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 6,
									}}>
									<Bookmark size={13} color={palette.muted} />
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{wishlistCount} candidat{wishlistCount > 1 ? "s" : ""}{" "}
										{wishlistCount > 1 ? "ont" : "a"} sauvegardé cette offre
									</Text>
								</View>
							)}
						</View>

						{/* === Description du poste === */}
						<View>
							<Text accessibilityRole='header' style={sectionTitleStyle}>
								Description du poste
							</Text>
							<Text style={bodyStyle}>
								{job?.description || "Aucune description disponible"}
							</Text>
							{missions.length > 0 && (
								<View style={{ marginTop: 20, gap: 10 }}>
									<Text style={groupLabelStyle}>Missions principales</Text>
									{missions.map((mission, index) => (
										<View
											key={index}
											style={{
												flexDirection: "row",
												alignItems: "flex-start",
												gap: 12,
											}}>
											<View
												style={{
													width: 6,
													height: 6,
													borderRadius: 3,
													marginTop: 9,
													backgroundColor: palette.tint,
												}}
											/>
											<Text style={{ ...bodyStyle, flex: 1 }}>{mission}</Text>
										</View>
									))}
								</View>
							)}
						</View>

						{/* === Profil recherché === */}
						{hasProfileSection && (
							<View>
								<Text accessibilityRole='header' style={sectionTitleStyle}>
									Profil recherché
								</Text>
								<View style={{ gap: 20 }}>
									{searchedProfile.length > 0 && (
										<View style={{ gap: 10 }}>
											{searchedProfile.map((item, index) => (
												<View
													key={index}
													style={{
														flexDirection: "row",
														alignItems: "flex-start",
														gap: 10,
													}}>
													<View
														style={{
															width: 20,
															height: 20,
															borderRadius: 10,
															marginTop: 2,
															alignItems: "center",
															justifyContent: "center",
															backgroundColor: palette.tint20,
														}}>
														<Check
															size={12}
															color={palette.tint}
															strokeWidth={3}
														/>
													</View>
													<Text style={{ ...bodyStyle, flex: 1 }}>{item}</Text>
												</View>
											))}
										</View>
									)}
									{requirementGroups.map((group) => (
										<View key={group.title} style={{ gap: 10 }}>
											<Text style={groupLabelStyle}>{group.title}</Text>
											<View
												style={{
													flexDirection: "row",
													flexWrap: "wrap",
													gap: 8,
												}}>
												{group.items.map((item, index) => (
													<Tag key={index}>{item}</Tag>
												))}
											</View>
										</View>
									))}
								</View>
							</View>
						)}

						{/* === Conditions === */}
						<View>
							<Text accessibilityRole='header' style={sectionTitleStyle}>
								Conditions
							</Text>
							<View style={cardStyle}>
								{keyFacts.map((fact, i) => (
									<InfoRow
										key={fact.label}
										label={
											fact.label === "Temps"
												? "Temps de travail"
												: fact.label === "Contrat"
													? "Type de contrat"
													: fact.label
										}
										last={
											i === keyFacts.length - 1 && conditionRows.length === 0
										}>
										<InfoValue>{fact.value}</InfoValue>
									</InfoRow>
								))}
								{conditionRows.map((row, i) => (
									<InfoRow
										key={row.key}
										label={row.label}
										last={i === conditionRows.length - 1}>
										{row.values.map((v, j) => (
											<InfoValue key={j}>{v}</InfoValue>
										))}
									</InfoRow>
								))}
							</View>
						</View>

						{/* === Entreprise === */}
						{job?.companies && !isOwner && (
							<View>
								<Text accessibilityRole='header' style={sectionTitleStyle}>
									Entreprise
								</Text>
								<View style={cardStyle}>
									<PressableScale
										pressedScale={0.98}
										onPress={() => {
											const next = !companyExpanded;
											setCompanyExpanded(next);
											if (next) {
												setTimeout(() => {
													scrollViewRef.current?.scrollToEnd({
														animated: true,
													});
												}, 150);
											}
										}}
										accessibilityRole='button'
										accessibilityState={{ expanded: companyExpanded }}
										accessibilityLabel={`À propos de ${job.companies.name}`}
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 12,
											padding: 16,
										}}>
										<Avatar size='md'>
											<AvatarFallbackText>
												{job.companies.name?.[0] || "?"}
											</AvatarFallbackText>
											{job.companies.logo_url && (
												<AvatarImage source={{ uri: job.companies.logo_url }} />
											)}
										</Avatar>
										<View style={{ flex: 1, gap: 2 }}>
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
														fontSize: 16,
														lineHeight: 22,
														fontFamily: "Inter_600SemiBold",
														color: palette.text,
													}}>
													{job.companies.name}
												</Text>
												{isVerifiedCompany && (
													<ShieldCheck size={15} color={palette.success} />
												)}
											</View>
											<Text
												style={{
													fontSize: 13,
													lineHeight: 18,
													color: palette.muted,
												}}>
												{companyExpanded
													? "Masquer"
													: "À propos de l'entreprise"}
											</Text>
										</View>
										<View
											style={{
												transform: [
													{ rotate: companyExpanded ? "180deg" : "0deg" },
												],
											}}>
											<ChevronDown size={20} color={palette.muted} />
										</View>
									</PressableScale>
									{companyExpanded && (
										<Animated.View entering={FadeIn.duration(200)}>
											{hairline()}
											<Text
												style={{
													...bodyStyle,
													fontSize: 15,
													lineHeight: 22,
													padding: 16,
												}}>
												{job.companies.description ||
													"Entreprise spécialisée dans les services de sécurité et de surveillance. Nous offrons des solutions professionnelles adaptées à tous types d'établissements."}
											</Text>
										</Animated.View>
									)}
									{hairline()}
									<PressableScale
										pressedScale={0.98}
										onPress={() =>
											router.push({
												pathname: "/companyprofile",
												params: { id: job.company_id },
											})
										}
										accessibilityRole='button'
										accessibilityLabel={`Voir la page de ${job.companies.name} et ses offres`}
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 12,
											paddingHorizontal: 16,
											paddingVertical: 14,
										}}>
										<Text
											style={{
												flex: 1,
												fontSize: 15,
												lineHeight: 21,
												fontFamily: "Inter_600SemiBold",
												color: palette.tint,
											}}>
											Voir l'entreprise et ses offres
										</Text>
										<ChevronRight size={18} color={palette.muted} />
									</PressableScale>
								</View>
							</View>
						)}

						{/* === Candidats (pro propriétaire) === */}
						{isOwner && (
							<View>
								<Text accessibilityRole='header' style={sectionTitleStyle}>
									Candidats
									{job?.applications?.length ? (
										<Text
											style={{ ...sectionTitleStyle, color: palette.muted }}>
											{"  "}
											{job.applications.length}
										</Text>
									) : null}
								</Text>
								{job?.applications && job.applications.length > 0 ? (
									<View style={cardStyle}>
										{job.applications.map((apply, index) => {
											const status = APPLICATION_STATUS[
												apply.current_status
											] || {
												label: apply.current_status,
												accent: "info",
											};
											const fullName = `${apply.profiles?.firstname || ""} ${
												apply.profiles?.lastname || ""
											}`.trim();
											return (
												<View key={apply.id}>
													<PressableScale
														pressedScale={0.98}
														onPress={() =>
															router.push({
																pathname: "/application",
																params: {
																	id: job.id,
																	company_id: job.company_id,
																	apply_id: apply.id,
																},
															})
														}
														accessibilityRole='button'
														accessibilityLabel={`${fullName}, ${status.label || ""}`}
														style={{
															flexDirection: "row",
															alignItems: "center",
															gap: 12,
															paddingHorizontal: 16,
															paddingVertical: 14,
														}}>
														<Avatar size='sm'>
															<AvatarFallbackText>
																{fullName || "?"}
															</AvatarFallbackText>
															{apply.profiles?.avatar_url ? (
																<AvatarImage
																	source={{ uri: apply.profiles.avatar_url }}
																/>
															) : null}
														</Avatar>
														<View style={{ flex: 1, gap: 6 }}>
															<Text
																numberOfLines={1}
																style={{
																	fontSize: 16,
																	lineHeight: 22,
																	fontFamily: "Inter_600SemiBold",
																	color: palette.text,
																}}>
																{fullName}
															</Text>
															{apply.current_status && (
																<View style={{ alignSelf: "flex-start" }}>
																	<StatusChip
																		label={status.label}
																		accent={status.accent}
																	/>
																</View>
															)}
														</View>
														<ChevronRight size={18} color={palette.muted} />
													</PressableScale>
													{index < job.applications.length - 1 && hairline(68)}
												</View>
											);
										})}
									</View>
								) : (
									<Text
										style={{
											fontSize: 15,
											lineHeight: 21,
											color: palette.muted,
										}}>
										Aucun candidat pour cette offre pour le moment.
									</Text>
								)}
							</View>
						)}

						{/* === Sponsoring (pro propriétaire) : paiement Stripe dans une feuille === */}
						{isOwner && job && !job.isLastMinute && !isArchived && (
							<PressableScale
								disabled={Boolean(isSponsored) || sponsorPaying}
								onPress={() => setShowSponsor(true)}
								accessibilityRole={isSponsored ? "text" : "button"}
								accessibilityLabel={
									isSponsored
										? `Offre sponsorisée jusqu'au ${new Date(job.sponsorship_date).toLocaleDateString("fr-FR")}`
										: "Sponsoriser l'offre"
								}
								accessibilityHint={isSponsored ? undefined : "Choisir la durée et payer"}
								style={{
									...cardStyle,
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									paddingHorizontal: 16,
									paddingVertical: 14,
								}}>
								<View
									style={{
										width: 36,
										height: 36,
										borderRadius: 10,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.tint20,
									}}>
									<Sparkles size={18} color={palette.tint} />
								</View>
								<View style={{ flex: 1, gap: 2 }}>
									<Text
										style={{
											fontSize: 16,
											lineHeight: 22,
											fontFamily: "Inter_600SemiBold",
											color: palette.text,
										}}>
										{isSponsored ? "Offre sponsorisée" : "Sponsoriser l'offre"}
									</Text>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{isSponsored
											? `En tête des résultats jusqu'au ${new Date(job.sponsorship_date).toLocaleDateString("fr-FR")}`
											: "Placez-la en tête des résultats"}
									</Text>
								</View>
								{!isSponsored &&
									(sponsorPaying ? (
										<ActivityIndicator size='small' color={palette.muted} />
									) : (
										<ChevronRight size={18} color={palette.muted} />
									))}
							</PressableScale>
						)}

						{/* === Archivage (pro propriétaire) === */}
						{isOwner && (
							<PressableScale
								onPress={isArchived ? handleRepublish : handleArchive}
								accessibilityRole='button'
								style={{
									...cardStyle,
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "center",
									gap: 8,
									height: 52,
								}}>
								{isArchived ? (
									<ArchiveRestore size={18} color={palette.tint} />
								) : (
									<Archive size={18} color={palette.danger} />
								)}
								<Text
									style={{
										fontSize: 16,
										fontFamily: "Inter_600SemiBold",
										color: isArchived ? palette.tint : palette.danger,
									}}>
									{isArchived ? "Remettre en ligne" : "Archiver l'offre"}
								</Text>
							</PressableScale>
						)}
					</Animated.View>
				</ScrollView>
			)}

			{/* Bouton fixe en bas pour candidat */}
			{role === "candidat" && (
				<View
					style={{
						position: "absolute",
						bottom: 0,
						left: 0,
						right: 0,
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: Math.max(insets.bottom, 16),
						backgroundColor: palette.background,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					<PressableScale
						disabled={Boolean(isApplied || isLoading || jobArchived)}
						onPress={handleApply}
						accessibilityRole='button'
						accessibilityState={{ disabled: Boolean(isApplied || jobArchived) }}
						style={{
							height: 52,
							borderRadius: 12,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 8,
							backgroundColor: isApplied
								? palette.success20
								: jobArchived
									? palette.cardBackground
									: palette.tint,
						}}>
						{isApplied && (
							<Check size={18} color={palette.success} strokeWidth={2.5} />
						)}
						{!isApplied && jobArchived && (
							<Archive size={18} color={palette.muted} strokeWidth={2} />
						)}
						<Text
							style={{
								fontSize: 17,
								fontFamily: "Inter_600SemiBold",
								color: isApplied
									? palette.success
									: jobArchived
										? palette.muted
										: "#FFFFFF",
							}}>
							{isApplied
								? "Vous avez déjà postulé"
								: jobArchived
									? "Offre archivée"
									: "Postuler"}
						</Text>
					</PressableScale>
				</View>
			)}

			{/* Sponsoring : choix de la durée (pro propriétaire) */}
			{isOwner ? (
				<SponsorSheet
					palette={palette}
					isOpen={showSponsor}
					onClose={() => setShowSponsor(false)}
					onChoose={sponsor}
				/>
			) : null}

			{/* Confirmation — archivage (pro propriétaire) */}
			<ConfirmDialog
				isOpen={showArchiveDialog}
				onClose={() => setShowArchiveDialog(false)}
				icon={Archive}
				accent='danger'
				title='Archiver cette offre ?'
				message={`Elle ne sera plus visible par les candidats et ne recevra plus de candidatures. La remettre en ligne plus tard comptera comme une nouvelle publication : 1 offre de votre quota sur 30 jours${job?.isLastMinute ? " et 1 crédit Last Minute" : ""}. Archiver ne libère pas de place dans votre quota.`}
				confirmLabel='Archiver'
				onConfirm={confirmArchive}
			/>

			{/* Confirmation — remise en ligne (nouvelle publication) */}
			<ConfirmDialog
				isOpen={showRepublishDialog}
				onClose={() => setShowRepublishDialog(false)}
				icon={ArchiveRestore}
				title='Remettre l’offre en ligne ?'
				message={`C'est une nouvelle publication : elle utilise 1 offre de votre quota sur 30 jours${job?.isLastMinute ? " et 1 crédit Last Minute (visible 7 jours, jusqu'à sa date de début)" : ""}.`}
				confirmLabel='Remettre en ligne'
				onConfirm={confirmRepublish}
			/>

			{/* Modal de confirmation pour postuler */}
			<Modal isOpen={showApplyModal} onClose={() => setShowApplyModal(false)}>
				<ModalBackdrop />
				<ModalContent
					style={{
						maxWidth: 400,
						backgroundColor: palette.cardBackground,
						borderRadius: 20,
						borderWidth: 1,
						borderColor: palette.border,
						padding: 24,
					}}>
					<View style={{ alignItems: "center", gap: 16 }}>
						<View
							style={{
								width: 56,
								height: 56,
								borderRadius: 16,
								backgroundColor: palette.tint20,
								alignItems: "center",
								justifyContent: "center",
							}}>
							<CheckCircle size={28} color={palette.tint} />
						</View>
						<View style={{ alignItems: "center", gap: 8 }}>
							<Text
								style={{
									fontSize: 20,
									lineHeight: 24,
									letterSpacing: -0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
									textAlign: "center",
								}}>
								Postuler à cette offre ?
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								{job?.companies?.name
									? `Votre profil sera transmis à ${job.companies.name}. `
									: ""}
								Vous recevrez une notification à chaque étape de votre
								candidature.
							</Text>
						</View>
						<View
							style={{
								flexDirection: "row",
								gap: 12,
								width: "100%",
								marginTop: 8,
							}}>
							<PressableScale
								onPress={() => setShowApplyModal(false)}
								accessibilityRole='button'
								style={{
									flex: 1,
									height: 48,
									borderRadius: 12,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.muted20,
								}}>
								<Text
									style={{
										fontSize: 16,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									Annuler
								</Text>
							</PressableScale>
							<PressableScale
								onPress={confirmApply}
								accessibilityRole='button'
								style={{
									flex: 1,
									height: 48,
									borderRadius: 12,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.tint,
								}}>
								<Text
									style={{
										fontSize: 16,
										fontFamily: "Inter_600SemiBold",
										color: "#FFFFFF",
									}}>
									Postuler
								</Text>
							</PressableScale>
						</View>
					</View>
				</ModalContent>
			</Modal>
		</View>
	);
};

export default JobScreen;
