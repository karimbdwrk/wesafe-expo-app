import React, { useState, useEffect, useCallback } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	Platform,
	Keyboard,
	KeyboardAvoidingView,
	TouchableOpacity,
	Pressable as RNPressable,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
	useRouter,
	useLocalSearchParams,
	useFocusEffect,
	useNavigation,
} from "expo-router";

import { createSupabaseClient } from "@/lib/supabase";

import { Box } from "@/components/ui/box";
import { Pressable } from "@/components/ui/pressable";
import { Heading } from "@/components/ui/heading";
import {
	Avatar,
	AvatarImage,
	AvatarFallbackText,
} from "@/components/ui/avatar";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";
import { Text } from "@/components/ui/text";
import { Icon } from "@/components/ui/icon";
import { Modal, ModalBackdrop, ModalContent } from "@/components/ui/modal";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import { Input, InputField } from "@/components/ui/input";
import { Textarea, TextareaInput } from "@/components/ui/textarea";

import MessageThread from "@/components/MessageThread";

import {
	Check,
	Hourglass,
	X,
	MapPin,
	CheckCircle,
	XCircle,
	FileCheck,
	FileText,
	ChevronRight,
	AlertTriangle,
	MessagesSquare,
	ShieldCheck,
	Send,
	UserCheck,
	PenLine,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import {
	SELECT_CANDIDATE,
	REJECT_CANDIDATE,
	GENERATE_CONTRACT,
} from "@/utils/activityEvents";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";

import { sendApplicationSelectedEmail } from "@/utils/sendApplicationSelectedEmail";
import { sendRecruitmentStatusEmail } from "@/utils/sendRecruitmentStatusEmail";
import { getCategoryLabel } from "@/constants/categories";
import { formatSalary } from "@/constants/salary";
import Colors from "@/constants/Colors";

import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";

const STATUS_ORDER = [
	"applied",
	"selected",
	"contract_sent",
	"contract_signed_candidate",
	"contract_signed_pro",
];

const STATUS_ORDER_STANDARD = ["applied", "selected", "confirmed"];

const STATUS_CONFIG = {
	applied: {
		title: "Candidature envoyée",
		descriptionCandidate: "Votre candidature a été envoyée avec succès.",
		descriptionPro: "Un candidat a postulé à cette annonce.",
		messageCandidate: "Votre candidature est en cours d'examen. Le recruteur reviendra vers vous prochainement.",
		color: Colors.light.success,
	},

	selected: {
		title: "Profil sélectionné",
		descriptionCandidate: "Le recruteur étudie votre profil.",
		descriptionPro: "Vous avez sélectionné ce candidat pour la suite.",
		messageCandidate: "Votre profil a été sélectionné ! Le recruteur va rentrer en contact avec vous pour la suite du processus.",
		color: Colors.light.tint,
	},

	contract_sent: {
		title: "Contrat envoyé",
		descriptionCandidate: "Un contrat vous a été transmis.",
		descriptionPro: "Vous avez envoyé un contrat au candidat.",
		messageCandidate: "Un contrat vous a été envoyé. Consultez-le et signez-le pour confirmer la mission.",
		color: Colors.light.warning,
	},

	contract_signed_candidate: {
		title: "Contrat signé",
		descriptionCandidate: "Vous avez signé le contrat.",
		descriptionPro: "Le candidat a signé le contrat.",
		messageCandidate: "Vous avez signé le contrat. En attente de la signature du recruteur pour finaliser la mission.",
		color: Colors.light.success,
	},

	contract_signed_pro: {
		title: "Contrat finalisé",
		descriptionCandidate:
			"Le recruteur a signé le contrat. \nLa mission est confirmée.",
		descriptionPro:
			"Vous avez signé le contrat. \nLa mission est confirmée.",
		messageCandidate: "Mission confirmée ! Les deux parties ont signé le contrat. Bonne mission !",
		color: Colors.light.success,
		isFinal: true,
	},

	confirmed: {
		title: "Mission confirmée",
		descriptionCandidate: "Le recruteur a confirmé votre mission.",
		descriptionPro: "Vous avez confirmé la mission.",
		messageCandidate: "Mission confirmée ! Le recruteur a validé votre participation. Bonne mission !",
		color: Colors.light.success,
		isFinal: true,
	},

	rejected: {
		title: "Candidature refusée",
		descriptionCandidate: "Votre candidature n’a pas été retenue.",
		descriptionPro: "Vous avez refusé cette candidature.",
		messageCandidate: "Votre candidature n'a pas été retenue pour ce poste. N'hésitez pas à postuler à d'autres annonces.",
		color: Colors.light.danger,
		isFinal: true,
	},

	// 🟡 PENDING (fictif)
	pending: {
		color: Colors.light.muted,
	},
};

// Couleur sémantique (token) associée à chaque statut, pour l'affichage
const STATUS_ACCENT = {
	applied: "tint",
	selected: "info",
	contract_sent: "warning",
	contract_signed_candidate: "success",
	contract_signed_pro: "success",
	confirmed: "success",
	rejected: "danger",
};

const STATUS_ICON = {
	applied: Send,
	selected: UserCheck,
	contract_sent: FileText,
	contract_signed_candidate: PenLine,
	contract_signed_pro: CheckCircle,
	confirmed: CheckCircle,
	rejected: XCircle,
};

/** Titre de groupe en petites capitales, au-dessus d'une liste groupée. */
const GroupLabel = ({ palette, children }) => (
	<Text
		accessibilityRole='header'
		style={{
			fontSize: 13,
			lineHeight: 18,
			letterSpacing: 0.2,
			fontFamily: "Inter_600SemiBold",
			color: palette.muted,
			textTransform: "uppercase",
			marginLeft: 4,
			marginBottom: 8,
		}}>
		{children}
	</Text>
);

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

/**
 * Ligne de liste groupée : visuel à gauche (pastille d'icône ou avatar),
 * titre, sous-titre, compteur optionnel et chevron. Surlignage au toucher.
 */
const LinkRow = ({
	palette,
	icon: IconCmp,
	accent = "tint",
	leading,
	title,
	subtitle,
	badge,
	onPress,
	last,
}) => (
	<RNPressable
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={[
			title,
			subtitle,
			badge ? `${badge} non lu${badge > 1 ? "s" : ""}` : null,
		]
			.filter(Boolean)
			.join(", ")}
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
			}}>
			{leading || (
				<View
					style={{
						width: 32,
						height: 32,
						borderRadius: 8,
						backgroundColor: palette[`${accent}20`],
						alignItems: "center",
						justifyContent: "center",
					}}>
					<IconCmp size={17} color={palette[accent]} />
				</View>
			)}
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					numberOfLines={1}
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{title}
				</Text>
				{subtitle ? (
					<Text
						numberOfLines={1}
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: palette.muted,
						}}>
						{subtitle}
					</Text>
				) : null}
			</View>
			{badge > 0 ? (
				<View
					style={{
						minWidth: 22,
						height: 22,
						paddingHorizontal: 7,
						borderRadius: 11,
						backgroundColor: palette.danger,
						alignItems: "center",
						justifyContent: "center",
					}}>
					<Text
						style={{
							fontSize: 12,
							lineHeight: 16,
							fontFamily: "Inter_700Bold",
							color: "#FFFFFF",
						}}>
						{badge > 99 ? "99+" : badge}
					</Text>
				</View>
			) : null}
			<ChevronRight size={18} color={palette.muted} />
		</View>
		{!last && (
			<View
				style={{
					height: 1,
					marginLeft: 60,
					backgroundColor: palette.border,
				}}
			/>
		)}
	</RNPressable>
);

/** Fenêtre de confirmation : pastille d'icône, titre, message, Annuler / Confirmer. */
const ConfirmDialog = ({
	palette,
	isOpen,
	onClose,
	icon: IconCmp,
	accent,
	title,
	message,
	confirmLabel,
	onConfirm,
}) => (
	<Modal isOpen={isOpen} onClose={onClose}>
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
			<View style={{ alignItems: "center", gap: 8 }}>
				<View
					style={{
						width: 56,
						height: 56,
						borderRadius: 28,
						backgroundColor: palette[`${accent}20`],
						alignItems: "center",
						justifyContent: "center",
						marginBottom: 8,
					}}>
					<IconCmp size={26} color={palette[accent]} />
				</View>
				<Text
					style={{
						fontSize: 20,
						lineHeight: 24,
						letterSpacing: -0.2,
						fontFamily: "Inter_600SemiBold",
						color: palette.text,
						textAlign: "center",
					}}>
					{title}
				</Text>
				<Text
					style={{
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
					}}>
					{message}
				</Text>
			</View>
			<View style={{ flexDirection: "row", gap: 12, marginTop: 24 }}>
				<PressableScale
					onPress={onClose}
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
					onPress={onConfirm}
					accessibilityRole='button'
					style={{
						flex: 1,
						height: 48,
						borderRadius: 12,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette[accent],
					}}>
					<Text
						numberOfLines={1}
						style={{
							fontSize: 16,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						{confirmLabel}
					</Text>
				</PressableScale>
			</View>
		</ModalContent>
	</Modal>
);

const ApplicationScreen = () => {
	const router = useRouter();
	const navigation = useNavigation();
	const { id, title, company_id, category, apply_id, name, openMessaging } =
		useLocalSearchParams();
	const { user, role, accessToken, userProfile } = useAuth();
	const { isDark } = useTheme();
	const toast = useToast();
	const insets = useSafeAreaInsets();
	const {
		toggleWishlistJob,
		getWishlistJobs,
		isJobInWishlist,
		isJobApplied,
		applyToJob,
		getById,
		getAll,
		create,
		confirmApplication,
		selectApplication,
		refuseApplication,
		updateApplicationStatus,
		createNotification,
		trackActivity,
	} = useDataContext();

	const [isLoading, setIsLoading] = useState(false);

	const [showModal, setShowModal] = useState(false);
	const [showSelectModal, setShowSelectModal] = useState(false);
	const [showRejectModal, setShowRejectModal] = useState(false);
	const [showConfirmMissionModal, setShowConfirmMissionModal] =
		useState(false);
	const [showGenerateContractModal, setShowGenerateContractModal] =
		useState(false);
	const [contractHourlyRate, setContractHourlyRate] = useState("");
	const [contractLocation, setContractLocation] = useState("");
	const [contractStartDate, setContractStartDate] = useState(null);
	const [contractEndDate, setContractEndDate] = useState(null);
	const [showContractStartDatePicker, setShowContractStartDatePicker] =
		useState(false);
	const [showContractEndDatePicker, setShowContractEndDatePicker] =
		useState(false);
	const [showMessaging, setShowMessaging] = useState(false);
	const [isOtherPartyTyping, setIsOtherPartyTyping] = useState(false);
	const [keyboardPadding, setKeyboardPadding] = useState(0);
	const [isOtherPartyOnline, setIsOtherPartyOnline] = useState(false);

	const [isInWishlist, setIsInWishlist] = useState(false);
	const [isSelected, setIsSelected] = useState(false);
	const [isRefused, setIsRefused] = useState(false);
	const [currentStatus, setCurrentStatus] = useState("");

	const [application, setApplication] = useState([]);
	const [applicationStatus, setApplicationStatus] = useState([]);
	const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);

	const [contractGenerated, setContractGenerated] = useState(false);
	const [draftContractExists, setDraftContractExists] = useState(false);
	const presenceIntervalRef = React.useRef(null);
	const hasAutoOpenedMessaging = React.useRef(false);
	const hasLoadedOnce = React.useRef(false);

	const loadData = async (showLoading = true) => {
		if (showLoading) {
			setIsLoading(true);
		}
		const data = await getById(
			"applications",
			apply_id,
			"*,jobs(*), profiles(*), companies(*)",
		);
		setApplication(data);
		setCurrentStatus(data.current_status);
		hasLoadedOnce.current = true;
		if (data?.job_id) checkWishlist(data.job_id);
		if (showLoading) {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		console.log("application data:", application);
	}, [application]);

	const loadContractStatus = async () => {
		if (!apply_id || !accessToken) return;
		try {
			const supabase = createSupabaseClient(accessToken);
			const { data } = await supabase
				.from("contracts")
				.select("id, status")
				.eq("apply_id", apply_id)
				.eq("status", "draft");
			setDraftContractExists(Array.isArray(data) && data.length > 0);
		} catch (err) {
			console.error("Error loading contract status:", err);
		}
	};

	const loadApplicationStatus = async () => {
		const data = await getAll(
			"application_status_events",
			"*",
			`&application_id=eq.${apply_id}`,
			1,
			10,
			"created_at.asc",
		);
		setApplicationStatus(data.data);
	};

	const loadUnreadMessagesCount = async () => {
		if (!user?.id || !apply_id) return;

		try {
			const supabase = createSupabaseClient(accessToken);
			const { count, error } = await supabase
				.from("messages")
				.select("*", { count: "exact", head: true })
				.eq("apply_id", apply_id)
				.neq("sender_id", user.id)
				.eq("is_read", false);

			if (!error) {
				setUnreadMessagesCount(count || 0);
			}
		} catch (error) {
			console.error("Error loading unread messages count:", error);
		}
	};

	const updatePresence = async () => {
		if (!user?.id || !apply_id || !accessToken) return;

		try {
			const supabase = createSupabaseClient(accessToken);
			await supabase.from("user_presence").upsert({
				user_id: user.id,
				apply_id: apply_id,
				last_seen: new Date().toISOString(),
			});
		} catch (error) {
			console.error("Error updating presence:", error);
		}
	};

	const markApplicationNotificationsAsRead = async () => {
		if (!user?.id || !apply_id || !accessToken) return;

		try {
			const supabase = createSupabaseClient(accessToken);
			await supabase
				.from("notifications")
				.update({ is_read: true, read_at: new Date().toISOString() })
				.eq("recipient_id", user.id)
				.eq("entity_id", apply_id)
				.eq("entity_type", "application")
				.eq("is_read", false);
			console.log("✅ Notifications de candidature marquées comme lues");
		} catch (error) {
			console.error("Error marking notifications as read:", error);
		}
	};

	const resetApplicationNotification = async () => {
		console.log(
			"🔄 resetApplicationNotification appelée - role:",
			role,
			"user:",
			user?.id,
			"apply_id:",
			apply_id,
		);

		if (!user?.id || !apply_id || !accessToken) {
			console.warn("⚠️ resetApplicationNotification: données manquantes");
			return;
		}

		try {
			const supabase = createSupabaseClient(accessToken);
			// Si pro, on met company_notification à false
			// Si candidat, on met candidate_notification à false
			const updateField =
				role === "pro"
					? { company_notification: false }
					: { candidate_notification: false };

			console.log("📝 Update field:", updateField);

			const { data, error } = await supabase
				.from("applications")
				.update(updateField)
				.eq("id", apply_id)
				.select();

			if (error) {
				console.error("❌ Erreur resetApplicationNotification:", error);
			} else {
				console.log(
					`✅ Notification application réinitialisée pour ${role}`,
					data,
				);
			}
		} catch (error) {
			console.error("Error resetting application notification:", error);
		}
	};

	useFocusEffect(
		useCallback(() => {
			console.warn("openMessaging on useFocusEffect :", openMessaging);
			// Ne pas afficher le spinner si on a déjà chargé les données (retour depuis contract)
			loadData(!hasLoadedOnce.current);
			loadApplicationStatus();
			loadContractStatus();
			loadUnreadMessagesCount();
			markApplicationNotificationsAsRead();
			resetApplicationNotification();

			// Ouvrir automatiquement l'ActionSheet si on vient d'une notification de message
			const shouldOpenMessaging =
				openMessaging === "true" && !hasAutoOpenedMessaging.current;

			// Nettoyer le paramètre immédiatement pour éviter les réouvertures
			if (openMessaging === "true") {
				router.setParams({ openMessaging: undefined });
			}

			if (shouldOpenMessaging) {
				hasAutoOpenedMessaging.current = true;
				setTimeout(() => {
					setShowMessaging(true);
				}, 600);
			}

			// Mettre à jour la présence immédiatement
			updatePresence();

			// Démarrer l'intervalle de présence
			presenceIntervalRef.current = setInterval(updatePresence, 3000);

			// Abonnement real-time pour les messages
			const supabase = createSupabaseClient(accessToken);
			const channel = supabase
				.channel(`messages-${apply_id}`)
				.on(
					"postgres_changes",
					{
						event: "*",
						schema: "public",
						table: "messages",
						filter: `apply_id=eq.${apply_id}`,
					},
					() => {
						// Recharger le compteur quand un message est ajouté/modifié
						loadUnreadMessagesCount();
					},
				)
				.subscribe();

			return () => {
				// Fermer l'ActionSheet quand on quitte la page
				setShowMessaging(false);

				if (presenceIntervalRef.current) {
					clearInterval(presenceIntervalRef.current);
				}
				supabase.removeChannel(channel);

				// Supprimer la présence immédiatement à la sortie
				const sup = createSupabaseClient(accessToken);
				sup.from("user_presence")
					.delete()
					.eq("user_id", user?.id)
					.eq("apply_id", apply_id)
					.then(() => {})
					.catch(() => {});
			};
		}, [openMessaging, apply_id]),
	);

	// Réinitialiser le flag quand on change de candidature
	useEffect(() => {
		hasAutoOpenedMessaging.current = false;
	}, [apply_id]);

	// Guard : candidat non vérifié
	useEffect(() => {
		if (
			role === "candidat" &&
			userProfile &&
			userProfile.profile_status !== "verified"
		) {
			toast.show({
				placement: "top",
				render: ({ id: toastId }) => (
					<CustomToast
						id={toastId}
						icon={AlertTriangle}
						color={
							isDark ? Colors.dark.warning : Colors.light.warning
						}
						title='Profil non vérifié'
						description='Votre profil doit être vérifié pour accéder à vos candidatures.'
					/>
				),
			});
			router.back();
		}
	}, [role, userProfile?.profile_status]);

	// useEffect(() => {
	// 	if (title) {
	// 		navigation.setOptions({
	// 			headerTitle: `Candidature - ${title}`,
	// 		});
	// 	}
	// }, [title, navigation]);

	useEffect(() => {
		const keyboardDidShowListener = Keyboard.addListener(
			"keyboardDidShow",
			() => {
				setKeyboardPadding(90);
			},
		);
		const keyboardDidHideListener = Keyboard.addListener(
			"keyboardDidHide",
			() => {
				setKeyboardPadding(0);
			},
		);

		return () => {
			keyboardDidShowListener.remove();
			keyboardDidHideListener.remove();
		};
	}, []);
	// Surveiller la présence de l'interlocuteur
	useEffect(() => {
		if (
			!apply_id ||
			!accessToken ||
			!application?.candidate_id ||
			!application?.company_id
		)
			return;

		const otherUserId =
			role === "pro" ? application.candidate_id : application.company_id;

		const checkPresence = async () => {
			const supabase = createSupabaseClient(accessToken);
			const { data } = await supabase
				.from("user_presence")
				.select("last_seen")
				.eq("user_id", otherUserId)
				.eq("apply_id", apply_id)
				.single();

			if (data) {
				const lastSeen = new Date(data.last_seen);
				const now = new Date();
				const diffMs = now - lastSeen;
				// Considérer en ligne si vu dans les 5 dernières secondes
				setIsOtherPartyOnline(diffMs < 5000);
			} else {
				setIsOtherPartyOnline(false);
			}
		};

		// Vérifier immédiatement
		checkPresence();

		// Vérifier toutes les 3 secondes
		const interval = setInterval(checkPresence, 3000);

		// Abonnement real-time pour les changements de présence
		const supabase = createSupabaseClient(accessToken);
		const channel = supabase
			.channel(`presence-${apply_id}-${otherUserId}`)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "user_presence",
					filter: `user_id=eq.${otherUserId}`,
				},
				() => {
					checkPresence();
				},
			)
			.subscribe();

		return () => {
			clearInterval(interval);
			supabase.removeChannel(channel);
		};
	}, [
		apply_id,
		accessToken,
		application?.candidate_id,
		application?.company_id,
		role,
	]);
	useEffect(() => {
		currentStatus &&
			console.log("Current application status:", currentStatus);
		if (
			currentStatus === "contract_sent" ||
			currentStatus === "contract_signed_candidate" ||
			currentStatus === "contract_signed_pro"
		) {
			setContractGenerated(true);
		} else {
			setContractGenerated(false);
		}
	}, [currentStatus]);

	useEffect(() => {
		if (!apply_id || !accessToken) return;

		const supabase = createSupabaseClient(accessToken);

		const channel = supabase
			.channel(`application_status`)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "application_status_events",
					filter: `application_id=eq.${apply_id}`, // adapte le nom de la colonne
				},
				(payload) => {
					console.log(
						"🟢 STATUS EVENT",
						payload.eventType,
						payload.new,
					);

					if (payload.eventType === "INSERT") {
						// Comme tu es en created_at.asc, on ajoute en bas
						setApplicationStatus((prev) =>
							[...prev, payload.new].sort(
								(a, b) =>
									new Date(a.created_at) -
									new Date(b.created_at),
							),
						);
						setCurrentStatus(payload.new.status);
					} else if (payload.eventType === "UPDATE") {
						// Si jamais tu modifies un event existant
						setApplicationStatus((prev) =>
							prev.map((s) =>
								s.id === payload.new.id ? payload.new : s,
							),
						);
						setCurrentStatus(payload.new.status);
					}
				},
			)
			.subscribe();

		return () => {
			supabase.removeChannel(channel);
		};
	}, [apply_id, accessToken]);

	const confirmSelect = async () => {
		const isNowSelected = await updateApplicationStatus(
			apply_id,
			"selected",
			"company",
		);
		// setIsSelected(bool);
		console.log("Candidat sélectionné :", isNowSelected);
		setCurrentStatus("selected");

		// Mettre à jour updated_at
		const supabase = createSupabaseClient(accessToken);
		await supabase
			.from("applications")
			.update({ updated_at: new Date().toISOString() })
			.eq("id", apply_id);

		setShowSelectModal(false);

		// Vérifier si le destinataire est actif sur le screen
		const { data: presenceData } = await supabase
			.from("user_presence")
			.select("apply_id")
			.eq("user_id", application.candidate_id)
			.eq("apply_id", apply_id)
			.gte("last_seen", new Date(Date.now() - 5000).toISOString())
			.single();

		if (presenceData) {
			console.log(
				"⏩ Notification ignorée - candidat actif sur le screen",
			);
		} else {
			await createNotification({
				recipientId: application.candidate_id,
				actorId: application.company_id,
				type: "application_selected",
				title: application.jobs.title,
				body: "Le recruteur souhaite poursuivre avec vous.",
				entityType: "application",
				entityId: apply_id,
			});
		}

		// Envoyer l'email au candidat
		await sendRecruitmentStatusEmail(
			application.profiles.email,
			`${application.profiles.firstname} ${application.profiles.lastname}`,
			application.companies?.name || application.jobs.company_name,
			"selected",
			application.jobs.title,
			"candidate",
			accessToken,
		);

		console.log(
			"application after select email content :",
			`${application.profiles.firstname} ${application.profiles.lastname}`,
			application.profiles.email,
			application.jobs.title,
			application.companies?.name,
		);
	};

	const handleSelect = () => {
		trackActivity(SELECT_CANDIDATE, { apply_id });
		setShowSelectModal(true);
	};

	const confirmMission = async () => {
		await updateApplicationStatus(apply_id, "confirmed", "company");
		setCurrentStatus("confirmed");

		const supabase = createSupabaseClient(accessToken);
		await supabase
			.from("applications")
			.update({ updated_at: new Date().toISOString() })
			.eq("id", apply_id);

		setShowConfirmMissionModal(false);

		const { data: presenceData } = await supabase
			.from("user_presence")
			.select("apply_id")
			.eq("user_id", application.candidate_id)
			.eq("apply_id", apply_id)
			.gte("last_seen", new Date(Date.now() - 5000).toISOString())
			.single();

		if (!presenceData) {
			await createNotification({
				recipientId: application.candidate_id,
				actorId: application.company_id,
				type: "mission_confirmed",
				title: application.jobs.title,
				body: "Le recruteur a confirmé votre mission.",
				entityType: "application",
				entityId: apply_id,
			});
		}

		await sendRecruitmentStatusEmail(
			application.profiles.email,
			`${application.profiles.firstname} ${application.profiles.lastname}`,
			application.companies?.name || application.jobs.company_name,
			"confirmed",
			application.jobs.title,
			"candidate",
			accessToken,
		);
	};

	const confirmGenerateContract = async () => {
		const isNowSelected = await updateApplicationStatus(
			apply_id,
			"contract_sent",
			"company",
		);
		// setIsSelected(bool);
		console.log("Candidat sélectionné :", isNowSelected);
		setCurrentStatus("contract_sent");

		// Mettre à jour updated_at
		const supabase = createSupabaseClient(accessToken);
		await supabase
			.from("applications")
			.update({ updated_at: new Date().toISOString() })
			.eq("id", apply_id);

		setContractGenerated(true);
		setShowGenerateContractModal(false);

		// Vérifier si le destinataire est actif sur le screen
		const { data: presenceData } = await supabase
			.from("user_presence")
			.select("apply_id")
			.eq("user_id", application.candidate_id)
			.eq("apply_id", apply_id)
			.gte("last_seen", new Date(Date.now() - 5000).toISOString())
			.single();

		if (presenceData) {
			console.log(
				"⏩ Notification ignorée - candidat actif sur le screen",
			);
		} else {
			await createNotification({
				recipientId: application.candidate_id,
				actorId: application.company_id,
				type: "contract_sent",
				title: "Contrat envoyé",
				body: "Le recruteur a envoyé un contrat pour votre candidature.",
				entityType: "application",
				entityId: apply_id,
			});
		}

		// Envoyer l'email au candidat
		await sendRecruitmentStatusEmail(
			application.profiles.email,
			`${application.profiles.firstname} ${application.profiles.lastname}`,
			application.companies?.name || application.jobs.company_name,
			"contract_sent",
			application.jobs.title,
			"candidate",
			accessToken,
		);
	};

	const handleGenerateContract = () => {
		trackActivity(GENERATE_CONTRACT, { apply_id });
		setShowGenerateContractModal(true);
	};

	const formatContractDate = (date) => {
		if (!date) return "Sélectionner une date";
		const d = new Date(date);
		const day = String(d.getDate()).padStart(2, "0");
		const month = String(d.getMonth() + 1).padStart(2, "0");
		const year = d.getFullYear();
		return `${day}/${month}/${year}`;
	};

	const handleSubmitContract = async () => {
		await create("contracts", {
			apply_id: apply_id,
			candidate_id: application.candidate_id,
			company_id: application.company_id,
			job_id: application.job_id,
			category: application.jobs?.category || null,
			hourly_rate: contractHourlyRate
				? parseFloat(contractHourlyRate)
				: null,
			work_location: contractLocation || null,
			start_date: contractStartDate
				? contractStartDate.toISOString().split("T")[0]
				: null,
			end_date: contractEndDate
				? contractEndDate.toISOString().split("T")[0]
				: null,
			isSigned: false,
		});
		await confirmGenerateContract();
	};

	const confirmReject = async () => {
		const isNowRejected = await updateApplicationStatus(
			apply_id,
			"rejected",
			"company",
		);
		console.log("Candidat refusé :", isNowRejected);
		setCurrentStatus("rejected");

		// Mettre à jour updated_at
		const supabase = createSupabaseClient(accessToken);
		await supabase
			.from("applications")
			.update({ updated_at: new Date().toISOString() })
			.eq("id", apply_id);

		setShowRejectModal(false);

		// Vérifier si le destinataire est actif sur le screen
		const { data: presenceData } = await supabase
			.from("user_presence")
			.select("apply_id")
			.eq("user_id", application.candidate_id)
			.eq("apply_id", apply_id)
			.gte("last_seen", new Date(Date.now() - 5000).toISOString())
			.single();

		if (presenceData) {
			console.log(
				"⏩ Notification ignorée - candidat actif sur le screen",
			);
		} else {
			await createNotification({
				recipientId: application.candidate_id,
				actorId: application.company_id,
				type: "application_rejected",
				title: "Profil refusé",
				body: "Le recruteur a refusé votre candidature.",
				entityType: "application",
				entityId: apply_id,
			});
		}

		// Envoyer l'email au candidat
		await sendRecruitmentStatusEmail(
			application.profiles.email,
			`${application.profiles.firstname} ${application.profiles.lastname}`,
			application.companies?.name || application.jobs.company_name,
			"rejected",
			application.jobs.title,
			"candidate",
			accessToken,
		);
	};

	const handleReject = () => {
		trackActivity(REJECT_CANDIDATE, { apply_id });
		setShowRejectModal(true);
	};

	const checkWishlist = async (jobId) => {
		const resolvedJobId = jobId || application?.job_id || id;
		if (!resolvedJobId || !user?.id) return;
		const inWishlist = await isJobInWishlist(resolvedJobId, user.id);
		setIsInWishlist(inWishlist);
	};

	useFocusEffect(
		useCallback(() => {
			const jobId = application?.job_id || id;
			if (jobId) checkWishlist(jobId);
		}, [application?.job_id, id]),
	);

	const formatDate = (date) => {
		const d = new Date(date);

		const day = String(d.getDate()).padStart(2, "0");
		const month = String(d.getMonth() + 1).padStart(2, "0");
		const year = d.getFullYear();

		const hours = String(d.getHours()).padStart(2, "0");
		const minutes = String(d.getMinutes()).padStart(2, "0");

		return `${day}/${month}/${year} - ${hours}:${minutes}`;
	};

	const buildTimelineSteps = (events) => {
		if (!events || events.length === 0) return [];

		const steps = [...events];

		const lastEvent = events[events.length - 1];
		const lastStatus = lastEvent.status;

		const lastConfig = STATUS_CONFIG[lastStatus];

		// ⛔ Cas finaux : on n’ajoute rien
		if (lastConfig?.isFinal) {
			return steps;
		}

		// Choisir l'ordre selon le plan d'abonnement
		const isStandard =
			application?.companies?.subscription_status === "standard";
		const order = isStandard ? STATUS_ORDER_STANDARD : STATUS_ORDER;

		// Trouver le statut suivant
		const currentIndex = order.indexOf(lastStatus);
		const nextStatus = order[currentIndex + 1];

		if (!nextStatus) return steps;

		// Ajouter un step pending fictif
		steps.push({
			status: nextStatus,
			isPending: true,
		});

		return steps;
	};

	const timelineSteps = buildTimelineSteps(applicationStatus);

	const palette = isDark ? Colors.dark : Colors.light;

	if (isLoading) {
		return (
			<View
				style={{
					flex: 1,
					backgroundColor: palette.background,
					paddingHorizontal: 20,
					paddingTop: 16,
					gap: 24,
				}}>
				<View style={{ ...groupCard(palette), padding: 16, gap: 14 }}>
					<Skeleton width='70%' height={22} />
					<View
						style={{
							flexDirection: "row",
							gap: 10,
							alignItems: "center",
						}}>
						<Skeleton width={32} height={32} radius={16} />
						<Skeleton width='40%' height={14} />
					</View>
					<View style={{ flexDirection: "row", gap: 6 }}>
						<Skeleton width={56} height={24} />
						<Skeleton width={48} height={24} />
						<Skeleton width={88} height={24} />
					</View>
				</View>
				<Skeleton width='100%' height={72} radius={12} />
				<View style={{ ...groupCard(palette), padding: 16, gap: 20 }}>
					{[0, 1, 2].map((i) => (
						<View key={i} style={{ flexDirection: "row", gap: 12 }}>
							<Skeleton width={24} height={24} radius={12} />
							<View style={{ flex: 1, gap: 6 }}>
								<Skeleton width='50%' height={14} />
								<Skeleton width='80%' height={12} />
							</View>
						</View>
					))}
				</View>
			</View>
		);
	}

	const job = application?.jobs;
	const companyName = application?.companies?.name || job?.company_name;
	const isVerifiedCompany =
		application?.companies?.subscription_status === "standard_plus" ||
		application?.companies?.subscription_status === "premium";
	const candidateName = [
		application?.profiles?.firstname,
		application?.profiles?.lastname,
	]
		.filter(Boolean)
		.join(" ");
	const otherPartyName = role === "pro" ? candidateName : companyName;

	const contractLabel = job?.contract_type
		? job.contract_type.length <= 4
			? job.contract_type.toUpperCase()
			: job.contract_type.charAt(0).toUpperCase() +
				job.contract_type.slice(1)
		: null;
	const metaTags = [
		job?.category ? getCategoryLabel(job.category) : null,
		contractLabel,
		job?.work_time
			? job.work_time.toLowerCase().includes("part")
				? "Temps partiel"
				: "Temps plein"
			: null,
	].filter(Boolean);
	const salaryLabel = job?.salary_type ? formatSalary(job) : null;
	const hasSalary = !!salaryLabel && salaryLabel !== "Non spécifié";

	const statusConfig = STATUS_CONFIG[currentStatus];
	const statusAccent = STATUS_ACCENT[currentStatus] || "muted";
	const StatusIcon = STATUS_ICON[currentStatus] || Hourglass;
	const statusMessage =
		role === "candidat"
			? statusConfig?.messageCandidate
			: statusConfig?.descriptionPro;

	const canMessage =
		currentStatus !== "applied" &&
		currentStatus !== "" &&
		application?.companies?.subscription_status !== "standard";
	const showContract =
		contractGenerated || (role === "pro" && draftContractExists);
	const contractSubtitle =
		role === "pro"
			? draftContractExists && !contractGenerated
				? "Brouillon — finaliser le contrat"
				: currentStatus === "contract_signed_pro"
					? "Voir le contrat"
					: "Voir et signer le contrat"
			: currentStatus === "contract_signed_candidate" ||
				  currentStatus === "contract_signed_pro"
				? "Voir le contrat"
				: "Voir et signer mon contrat";

	// Actions du recruteur selon l'étape
	let proPrimary = null;
	if (role === "pro" && currentStatus === "applied") {
		proPrimary = { label: "Sélectionner", onPress: () => handleSelect() };
	} else if (role === "pro" && currentStatus === "selected") {
		if (application?.companies?.subscription_status === "standard") {
			proPrimary = {
				label: "Confirmer la mission",
				onPress: () => setShowConfirmMissionModal(true),
			};
		} else if (!draftContractExists && !contractGenerated) {
			proPrimary = {
				label: "Générer le contrat",
				onPress: () =>
					router.push({
						pathname: "/contractgeneration",
						params: { application_id: application.id },
					}),
			};
		}
	}
	const showProActions =
		role === "pro" &&
		(currentStatus === "applied" || currentStatus === "selected");

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: showProActions ? 120 : 40,
					gap: 24,
				}}>
				{/* === Offre === */}
				<PressableScale
					onPress={() =>
						router.push({
							pathname: "/job",
							params: { id: job?.id },
						})
					}
					pressedScale={0.98}
					accessibilityRole='button'
					accessibilityLabel={[
						job?.title,
						companyName,
						"Voir l'offre",
					]
						.filter(Boolean)
						.join(", ")}
					style={{ ...groupCard(palette), padding: 16, gap: 12 }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "flex-start",
							gap: 12,
						}}>
						<Text
							accessibilityRole='header'
							style={{
								flex: 1,
								fontSize: 22,
								lineHeight: 28,
								letterSpacing: -0.4,
								fontFamily: "Inter_700Bold",
								color: palette.text,
							}}>
							{job?.title}
						</Text>
						<ChevronRight
							size={20}
							color={palette.muted}
							style={{ marginTop: 4 }}
						/>
					</View>

					{(role === "candidat" || job?.city) && (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
							}}>
							{role === "candidat" && (
								<Avatar size='sm'>
									<AvatarFallbackText>
										{companyName || "Entreprise"}
									</AvatarFallbackText>
									{application?.companies?.logo_url ? (
										<AvatarImage
											source={{
												uri: application.companies
													.logo_url,
											}}
										/>
									) : null}
								</Avatar>
							)}
							<View style={{ flex: 1 }}>
								{role === "candidat" && (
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
												fontSize: 15,
												lineHeight: 20,
												fontFamily: "Inter_500Medium",
												color: palette.text,
											}}>
											{companyName}
										</Text>
										{isVerifiedCompany && (
											<ShieldCheck
												size={14}
												color={palette.success}
											/>
										)}
									</View>
								)}
								{job?.city ? (
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 4,
										}}>
										<MapPin
											size={12}
											color={palette.muted}
										/>
										<Text
											numberOfLines={1}
											style={{
												fontSize: 13,
												lineHeight: 18,
												color: palette.muted,
											}}>
											{job.city}
											{job.department_code
												? ` (${job.department_code})`
												: ""}
										</Text>
									</View>
								) : null}
							</View>
						</View>
					)}

					{metaTags.length > 0 && (
						<View
							style={{
								flexDirection: "row",
								flexWrap: "wrap",
								gap: 6,
							}}>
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

					{hasSalary && (
						<Text
							style={{
								paddingTop: 12,
								borderTopWidth: 1,
								borderTopColor: palette.border,
								fontSize: 16,
								lineHeight: 20,
								fontFamily: "Inter_700Bold",
								color: palette.text,
							}}>
							{salaryLabel}
						</Text>
					)}
				</PressableScale>

				{/* === Statut actuel === */}
				{statusConfig?.title && (
					<View
						accessibilityRole='summary'
						style={{
							flexDirection: "row",
							gap: 12,
							padding: 16,
							borderRadius: 12,
							backgroundColor: palette[`${statusAccent}20`],
						}}>
						<View
							style={{
								width: 36,
								height: 36,
								borderRadius: 18,
								backgroundColor: palette.cardBackground,
								alignItems: "center",
								justifyContent: "center",
							}}>
							<StatusIcon
								size={18}
								color={palette[statusAccent]}
							/>
						</View>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								style={{
									fontSize: 16,
									lineHeight: 21,
									fontFamily: "Inter_600SemiBold",
									color: palette[statusAccent],
								}}>
								{statusConfig.title}
							</Text>
							{statusMessage ? (
								<Text
									style={{
										fontSize: 14,
										lineHeight: 20,
										color: palette.text,
									}}>
									{statusMessage.replace(/\s*\n\s*/g, " ")}
								</Text>
							) : null}
						</View>
					</View>
				)}

				{/* === Candidat (côté pro) === */}
				{role === "pro" && application?.profiles && (
					<View>
						<GroupLabel palette={palette}>Candidat</GroupLabel>
						<View style={groupCard(palette)}>
							<LinkRow
								palette={palette}
								leading={
									<Avatar size='sm'>
										<AvatarFallbackText>
											{candidateName || "Candidat"}
										</AvatarFallbackText>
										{application?.profiles?.avatar_url ? (
											<AvatarImage
												source={{
													uri: application.profiles
														.avatar_url,
												}}
											/>
										) : null}
									</Avatar>
								}
								title={candidateName || "Candidat"}
								subtitle='Voir le profil du candidat'
								onPress={() =>
									router.push({
										pathname: "/profile",
										params: {
											profile_id:
												application.candidate_id,
										},
									})
								}
								last
							/>
						</View>
					</View>
				)}

				{/* === Échanges : messagerie et contrat === */}
				{(canMessage || showContract) && (
					<View>
						<GroupLabel palette={palette}>Échanges</GroupLabel>
						<View style={groupCard(palette)}>
							{canMessage && (
								<LinkRow
									palette={palette}
									icon={MessagesSquare}
									accent='tint'
									title='Messagerie'
									subtitle={`Discuter avec ${otherPartyName || (role === "pro" ? "le candidat" : "le recruteur")}`}
									badge={unreadMessagesCount}
									onPress={() => setShowMessaging(true)}
									last={!showContract}
								/>
							)}
							{showContract && (
								<LinkRow
									palette={palette}
									icon={FileText}
									accent='warning'
									title='Contrat de mission'
									subtitle={contractSubtitle}
									onPress={() =>
										router.push({
											pathname: "/contract",
											params: {
												apply_id: application.id,
												candidate_id:
													application.candidate_id,
												company_id:
													application.company_id,
												job_id: application.job_id,
											},
										})
									}
									last
								/>
							)}
						</View>
					</View>
				)}

				{/* === Suivi === */}
				{timelineSteps.length > 0 && (
					<View>
						<GroupLabel palette={palette}>
							Suivi de la candidature
						</GroupLabel>
						<View style={{ ...groupCard(palette), padding: 16 }}>
							{timelineSteps.map((step, index) => {
								const config = STATUS_CONFIG[step.status];
								if (!config) return null;
								const isPending = step.isPending;
								const isLast =
									index === timelineSteps.length - 1;
								const accent =
									STATUS_ACCENT[step.status] || "muted";
								const description = isPending
									? "Cette étape est en attente."
									: role === "pro"
										? config.descriptionPro
										: config.descriptionCandidate;
								return (
									<View
										key={`${step.status}-${index}`}
										accessible
										accessibilityLabel={[
											config.title,
											isPending ? "en attente" : null,
											step.created_at
												? formatDate(step.created_at)
												: null,
										]
											.filter(Boolean)
											.join(", ")}
										style={{
											flexDirection: "row",
											gap: 12,
										}}>
										<View
											style={{
												alignItems: "center",
												width: 24,
											}}>
											{isPending ? (
												<View
													style={{
														width: 24,
														height: 24,
														borderRadius: 12,
														borderWidth: 2,
														borderStyle: "dashed",
														borderColor:
															palette.muted50,
													}}
												/>
											) : (
												<View
													style={{
														width: 24,
														height: 24,
														borderRadius: 12,
														backgroundColor:
															palette[accent],
														alignItems: "center",
														justifyContent:
															"center",
													}}>
													{step.status ===
													"rejected" ? (
														<X
															size={14}
															color='#FFFFFF'
															strokeWidth={3}
														/>
													) : (
														<Check
															size={14}
															color='#FFFFFF'
															strokeWidth={3}
														/>
													)}
												</View>
											)}
											{!isLast && (
												<View
													style={{
														flex: 1,
														width: 2,
														minHeight: 16,
														marginVertical: 4,
														borderRadius: 1,
														backgroundColor:
															palette.border,
													}}
												/>
											)}
										</View>
										<View
											style={{
												flex: 1,
												gap: 2,
												paddingBottom: isLast ? 0 : 20,
											}}>
											<Text
												style={{
													fontSize: 15,
													lineHeight: 20,
													fontFamily:
														"Inter_600SemiBold",
													color: isPending
														? palette.muted
														: palette.text,
												}}>
												{config.title}
											</Text>
											<Text
												style={{
													fontSize: 14,
													lineHeight: 20,
													color: palette.muted,
												}}>
												{description?.replace(
													/\s*\n\s*/g,
													" ",
												)}
											</Text>
											{!isPending && step.created_at && (
												<Text
													style={{
														marginTop: 2,
														fontSize: 12,
														lineHeight: 16,
														letterSpacing: 0.1,
														fontFamily:
															"Inter_500Medium",
														color: palette.muted,
													}}>
													{formatDate(
														step.created_at,
													)}
												</Text>
											)}
										</View>
									</View>
								);
							})}
						</View>
					</View>
				)}
			</ScrollView>

			{/* Barre d'actions du recruteur */}
			{showProActions && (
				<View
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						bottom: 0,
						flexDirection: "row",
						gap: 12,
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: Math.max(insets.bottom, 16),
						backgroundColor: palette.cardBackground,
						borderTopWidth: 1,
						borderTopColor: palette.border,
					}}>
					<PressableScale
						onPress={() => handleReject()}
						accessibilityRole='button'
						accessibilityLabel='Refuser la candidature'
						style={{
							flex: 1,
							height: 50,
							borderRadius: 12,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: palette.danger20,
						}}>
						<Text
							style={{
								fontSize: 16,
								fontFamily: "Inter_600SemiBold",
								color: palette.danger,
							}}>
							Refuser
						</Text>
					</PressableScale>
					{proPrimary && (
						<PressableScale
							onPress={proPrimary.onPress}
							accessibilityRole='button'
							style={{
								flex: 2,
								height: 50,
								borderRadius: 12,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.tint,
							}}>
							<Text
								numberOfLines={1}
								style={{
									fontSize: 16,
									fontFamily: "Inter_600SemiBold",
									color: "#FFFFFF",
								}}>
								{proPrimary.label}
							</Text>
						</PressableScale>
					)}
				</View>
			)}

			{/* Confirmation — sélection */}
			<ConfirmDialog
				palette={palette}
				isOpen={showSelectModal}
				onClose={() => setShowSelectModal(false)}
				icon={UserCheck}
				accent='tint'
				title='Sélectionner ce candidat ?'
				message='Le candidat sera prévenu que vous souhaitez poursuivre le recrutement avec lui.'
				confirmLabel='Sélectionner'
				onConfirm={confirmSelect}
			/>

			{/* Confirmation — mission (plan standard) */}
			<ConfirmDialog
				palette={palette}
				isOpen={showConfirmMissionModal}
				onClose={() => setShowConfirmMissionModal(false)}
				icon={CheckCircle}
				accent='success'
				title='Confirmer la mission ?'
				message='Le candidat sera prévenu que sa mission est confirmée. Cette action est définitive.'
				confirmLabel='Confirmer'
				onConfirm={confirmMission}
			/>

			{/* Confirmation — refus */}
			<ConfirmDialog
				palette={palette}
				isOpen={showRejectModal}
				onClose={() => setShowRejectModal(false)}
				icon={XCircle}
				accent='danger'
				title='Refuser cette candidature ?'
				message='Le candidat sera prévenu que sa candidature n’a pas été retenue. Cette action est définitive.'
				confirmLabel='Refuser'
				onConfirm={confirmReject}
			/>

			{/* Actionsheet formulaire pour générer le contrat */}
			<Actionsheet
				isOpen={showGenerateContractModal}
				onClose={() => setShowGenerateContractModal(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: isDark
							? Colors.dark.cardBackground
							: Colors.light.cardBackground,
						paddingBottom: 32,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<VStack
						space='lg'
						style={{
							width: "100%",
							paddingHorizontal: 4,
							paddingTop: 8,
							paddingBottom: 8,
						}}>
						{/* En-tête */}
						<HStack space='sm' style={{ alignItems: "center" }}>
							<Box
								style={{
									width: 36,
									height: 36,
									borderRadius: 18,
									backgroundColor: "#dbeafe",
									justifyContent: "center",
									alignItems: "center",
								}}>
								<Icon
									as={FileCheck}
									size='lg'
									style={{ color: Colors.light.tint }}
								/>
							</Box>
							<Heading
								size='lg'
								style={{
									color: isDark
										? Colors.dark.text
										: Colors.light.text,
								}}>
								Générer le contrat
							</Heading>
						</HStack>

						{/* Taux horaire */}
						<VStack space='xs'>
							<Text
								size='sm'
								style={{
									color: isDark
										? Colors.dark.muted
										: Colors.light.muted,
									fontWeight: "600",
								}}>
								Taux horaire brut (€/h)
							</Text>
							<Input
								variant='outline'
								size='md'
								style={{
									backgroundColor: isDark
										? Colors.dark.background
										: Colors.light.background,
									borderColor: isDark
										? Colors.dark.border
										: Colors.light.border,
								}}>
								<InputField
									value={contractHourlyRate}
									onChangeText={setContractHourlyRate}
									keyboardType='numeric'
									placeholder='Ex: 15.50'
									placeholderTextColor={
										isDark
											? Colors.dark.muted
											: Colors.light.muted
									}
									style={{
										color: isDark
											? Colors.dark.text
											: Colors.light.text,
									}}
								/>
							</Input>
						</VStack>

						{/* Lieu d'exécution */}
						<VStack space='xs'>
							<Text
								size='sm'
								style={{
									color: isDark
										? Colors.dark.muted
										: Colors.light.muted,
									fontWeight: "600",
								}}>
								Lieu d'exécution du contrat
							</Text>
							<Textarea
								size='md'
								style={{
									backgroundColor: isDark
										? Colors.dark.background
										: Colors.light.background,
									borderColor: isDark
										? Colors.dark.border
										: Colors.light.border,
								}}>
								<TextareaInput
									value={contractLocation}
									onChangeText={setContractLocation}
									placeholder={
										"Ex: Centre commercial Westfield Les 4 Temps\n15 Parvis de la Défense\n92000 Nanterre"
									}
									placeholderTextColor={
										isDark
											? Colors.dark.muted
											: Colors.light.muted
									}
									numberOfLines={3}
									multiline
									style={{
										color: isDark
											? Colors.dark.text
											: Colors.light.text,
										minHeight: 72,
										textAlignVertical: "top",
									}}
								/>
							</Textarea>
						</VStack>

						{/* Date de début */}
						<VStack space='xs'>
							<Text
								size='sm'
								style={{
									color: isDark
										? Colors.dark.muted
										: Colors.light.muted,
									fontWeight: "600",
								}}>
								Date de début
							</Text>
							<Pressable
								onPress={() => {
									Keyboard.dismiss();
									setShowContractStartDatePicker(true);
								}}>
								<Input
									variant='outline'
									size='md'
									isDisabled
									style={{
										pointerEvents: "none",
										backgroundColor: isDark
											? Colors.dark.background
											: Colors.light.background,
										borderColor: isDark
											? Colors.dark.border
											: Colors.light.border,
									}}>
									<InputField
										value={formatContractDate(
											contractStartDate,
										)}
										editable={false}
										style={{
											color: contractStartDate
												? isDark
													? Colors.dark.text
													: Colors.light.text
												: "#9ca3af",
										}}
									/>
								</Input>
							</Pressable>
						</VStack>

						{/* Date de fin (hors CDI) */}
						{application.jobs?.contract_type?.toLowerCase() !==
							"cdi" && (
							<VStack space='xs'>
								<Text
									size='sm'
									style={{
										color: isDark
											? Colors.dark.muted
											: Colors.light.muted,
										fontWeight: "600",
									}}>
									Date de fin
								</Text>
								<Pressable
									onPress={() => {
										Keyboard.dismiss();
										setShowContractEndDatePicker(true);
									}}>
									<Input
										variant='outline'
										size='md'
										isDisabled
										style={{
											pointerEvents: "none",
											backgroundColor: isDark
												? Colors.dark.background
												: Colors.light.background,
											borderColor: isDark
												? Colors.dark.border
												: Colors.light.border,
										}}>
										<InputField
											value={formatContractDate(
												contractEndDate,
											)}
											editable={false}
											style={{
												color: contractEndDate
													? isDark
														? Colors.dark.text
														: Colors.light.text
													: "#9ca3af",
											}}
										/>
									</Input>
								</Pressable>
							</VStack>
						)}

						{/* Boutons */}
						<HStack space='md' style={{ width: "100%" }}>
							<TouchableOpacity
								onPress={() =>
									setShowGenerateContractModal(false)
								}
								activeOpacity={0.75}
								style={{
									flex: 1,
									paddingVertical: 11,
									borderRadius: 10,
									alignItems: "center",
									borderWidth: 1,
									borderColor: isDark
										? Colors.dark.border
										: Colors.light.border,
									backgroundColor: isDark
										? Colors.dark.cardBackground
										: Colors.light.cardBackground,
								}}>
								<Text
									style={{
										fontWeight: "600",
										fontSize: 14,
										color: isDark
											? Colors.dark.muted
											: Colors.light.muted,
									}}>
									Annuler
								</Text>
							</TouchableOpacity>
							<TouchableOpacity
								onPress={handleSubmitContract}
								activeOpacity={0.75}
								style={{
									flex: 1,
									paddingVertical: 11,
									borderRadius: 10,
									alignItems: "center",
									borderWidth: 1,
									borderColor: isDark
										? Colors.dark.tint
										: Colors.light.tint,
									backgroundColor: "transparent",
								}}>
								<Text
									style={{
										fontWeight: "600",
										fontSize: 14,
										color: isDark
											? Colors.dark.tint
											: Colors.light.tint,
									}}>
									Générer
								</Text>
							</TouchableOpacity>
						</HStack>
					</VStack>
				</ActionsheetContent>
			</Actionsheet>

			{/* Actionsheet — Date de début du contrat */}
			<Actionsheet
				isOpen={showContractStartDatePicker}
				onClose={() => setShowContractStartDatePicker(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						paddingBottom: 32,
						backgroundColor: isDark
							? Colors.dark.cardBackground
							: Colors.light.cardBackground,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<VStack
						space='md'
						style={{
							width: "100%",
							alignItems: "center",
							paddingTop: 8,
						}}>
						<Text
							style={{
								fontWeight: "600",
								fontSize: 16,
								color: isDark
									? Colors.dark.text
									: Colors.light.text,
							}}>
							Date de début
						</Text>
						<DateTimePicker
							value={contractStartDate || new Date()}
							mode='date'
							display='spinner'
							onChange={(event, selectedDate) => {
								if (selectedDate)
									setContractStartDate(selectedDate);
							}}
							minimumDate={new Date()}
							style={{ width: "100%" }}
							textColor={
								isDark ? Colors.dark.text : Colors.light.text
							}
						/>
						<TouchableOpacity
							onPress={() =>
								setShowContractStartDatePicker(false)
							}
							activeOpacity={0.75}
							style={{
								backgroundColor: isDark
									? Colors.dark.cardBackground
									: Colors.light.cardBackground,
								borderWidth: 1,
								borderColor: isDark
									? Colors.dark.tint
									: Colors.light.tint,
								borderRadius: 10,
								paddingVertical: 11,
								alignItems: "center",
								width: "100%",
								marginTop: 8,
							}}>
							<Text
								style={{
									fontWeight: "700",
									fontSize: 14,
									color: isDark
										? Colors.dark.tint
										: Colors.light.tint,
								}}>
								Confirmer
							</Text>
						</TouchableOpacity>
					</VStack>
				</ActionsheetContent>
			</Actionsheet>

			{/* Actionsheet — Date de fin du contrat */}
			<Actionsheet
				isOpen={showContractEndDatePicker}
				onClose={() => setShowContractEndDatePicker(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						paddingBottom: 32,
						backgroundColor: isDark
							? Colors.dark.cardBackground
							: Colors.light.cardBackground,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<VStack
						space='md'
						style={{
							width: "100%",
							alignItems: "center",
							paddingTop: 8,
						}}>
						<Text
							style={{
								fontWeight: "600",
								fontSize: 16,
								color: isDark
									? Colors.dark.text
									: Colors.light.text,
							}}>
							Date de fin
						</Text>
						<DateTimePicker
							value={
								contractEndDate ||
								contractStartDate ||
								new Date()
							}
							mode='date'
							display='spinner'
							onChange={(event, selectedDate) => {
								if (selectedDate)
									setContractEndDate(selectedDate);
							}}
							minimumDate={contractStartDate || new Date()}
							style={{ width: "100%" }}
							textColor={
								isDark ? Colors.dark.text : Colors.light.text
							}
						/>
						<TouchableOpacity
							onPress={() => setShowContractEndDatePicker(false)}
							activeOpacity={0.75}
							style={{
								backgroundColor: isDark
									? Colors.dark.cardBackground
									: Colors.light.cardBackground,
								borderWidth: 1,
								borderColor: isDark
									? Colors.dark.tint
									: Colors.light.tint,
								borderRadius: 10,
								paddingVertical: 11,
								alignItems: "center",
								width: "100%",
								marginTop: 8,
							}}>
							<Text
								style={{
									fontWeight: "700",
									fontSize: 14,
									color: isDark
										? Colors.dark.tint
										: Colors.light.tint,
								}}>
								Confirmer
							</Text>
						</TouchableOpacity>
					</VStack>
				</ActionsheetContent>
			</Actionsheet>

			{/* Feuille de messagerie */}
			<Actionsheet
				isOpen={showMessaging}
				onClose={() => setShowMessaging(false)}
				snapPoints={[90]}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						padding: 0,
						borderWidth: 0,
						backgroundColor: palette.background,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator
							style={{ backgroundColor: palette.border }}
						/>
					</ActionsheetDragIndicatorWrapper>
					<KeyboardAvoidingView
						style={{ flex: 1, width: "100%" }}
						behavior={Platform.OS === "ios" ? "padding" : "height"}>
						<View
							style={{
								flex: 1,
								width: "100%",
								paddingBottom: keyboardPadding,
							}}>
							{/* En-tête : interlocuteur, présence, fermer */}
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									paddingHorizontal: 20,
									paddingTop: 4,
									paddingBottom: 12,
									borderBottomWidth: 1,
									borderBottomColor: palette.border,
								}}>
								<View>
									<Avatar size='md'>
										<AvatarFallbackText>
											{otherPartyName || "?"}
										</AvatarFallbackText>
										{(
											role === "pro"
												? application?.profiles
														?.avatar_url
												: application?.companies
														?.logo_url
										) ? (
											<AvatarImage
												source={{
													uri:
														role === "pro"
															? application
																	.profiles
																	.avatar_url
															: application
																	.companies
																	.logo_url,
												}}
											/>
										) : null}
									</Avatar>
									{isOtherPartyOnline && (
										<View
											accessibilityLabel='En ligne'
											style={{
												position: "absolute",
												right: -1,
												bottom: -1,
												width: 14,
												height: 14,
												borderRadius: 7,
												borderWidth: 2,
												borderColor:
													palette.cardBackground,
												backgroundColor:
													palette.success,
											}}
										/>
									)}
								</View>
								<View style={{ flex: 1, gap: 1 }}>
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
												fontSize: 17,
												lineHeight: 22,
												fontFamily: "Inter_600SemiBold",
												color: palette.text,
											}}>
											{otherPartyName}
										</Text>
										{role !== "pro" &&
											isVerifiedCompany && (
												<ShieldCheck
													size={14}
													color={palette.success}
												/>
											)}
									</View>
									<Text
										numberOfLines={1}
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{isOtherPartyTyping
											? "En train d'écrire…"
											: isOtherPartyOnline
												? `En ligne · ${job?.title || ""}`
												: job?.title}
									</Text>
								</View>
								<PressableScale
									onPress={() => setShowMessaging(false)}
									pressedScale={0.9}
									hitSlop={8}
									accessibilityRole='button'
									accessibilityLabel='Fermer'
									style={{
										width: 32,
										height: 32,
										borderRadius: 16,
										backgroundColor: palette.muted20,
										justifyContent: "center",
										alignItems: "center",
									}}>
									<X size={18} color={palette.text} />
								</PressableScale>
							</View>
							<MessageThread
								applyId={apply_id}
								otherPartyName={
									role === "pro"
										? `${application?.profiles?.firstname} ${application?.profiles?.lastname}`
										: application?.companies?.name ||
											application?.jobs?.company_name
								}
								isReadOnly={currentStatus === "rejected"}
								onTypingChange={(typing) =>
									setIsOtherPartyTyping(typing)
								}
							/>
						</View>
					</KeyboardAvoidingView>
				</ActionsheetContent>
			</Actionsheet>
		</View>
	);
};

const styles = StyleSheet.create({
	card: {
		width: "100%",
	},
});

export default ApplicationScreen;
