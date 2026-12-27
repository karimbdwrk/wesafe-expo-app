import React, { useState, useEffect, useRef } from "react";
import {
	View,
	ScrollView,
	TextInput,
	Platform,
	Animated,
	Easing,
	Keyboard,
	AppState,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { createSupabaseClient } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { SensitiveGate } from "@/components/SensitiveScreenGate";
import {
	ArrowUp,
	Check,
	CheckCheck,
	Clock,
	MessageCircle,
	Hourglass,
	Lock,
} from "lucide-react-native";

/** Intervalle au-delà duquel on affiche à nouveau l'heure dans un groupe de bulles. */
const GROUP_GAP_MS = 5 * 60 * 1000;

const isSameDay = (a, b) =>
	new Date(a).toDateString() === new Date(b).toDateString();

/** Libellé de séparateur de jour : « Aujourd'hui », « Hier » ou « lundi 3 mars ». */
const dayLabel = (date) => {
	const d = new Date(date);
	const today = new Date();
	const yesterday = new Date();
	yesterday.setDate(today.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
	if (d.toDateString() === yesterday.toDateString()) return "Hier";
	const label = d.toLocaleDateString("fr-FR", {
		weekday: "long",
		day: "numeric",
		month: "long",
		...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
	});
	return label.charAt(0).toUpperCase() + label.slice(1);
};

const timeLabel = (date) =>
	new Date(date).toLocaleTimeString("fr-FR", {
		hour: "2-digit",
		minute: "2-digit",
	});

// Animation de points pour l'indicateur de saisie (statique si « Réduire les animations »)
const TypingAnimation = ({ palette }) => {
	const reduceMotion = useReducedMotion();
	const dot1Y = useRef(new Animated.Value(0)).current;
	const dot2Y = useRef(new Animated.Value(0)).current;
	const dot3Y = useRef(new Animated.Value(0)).current;

	useEffect(() => {
		if (reduceMotion) return;
		const animateDot = (dotY, delay) =>
			Animated.sequence([
				Animated.delay(delay),
				Animated.timing(dotY, {
					toValue: -4,
					duration: 260,
					easing: Easing.out(Easing.quad),
					useNativeDriver: true,
				}),
				Animated.timing(dotY, {
					toValue: 0,
					duration: 260,
					easing: Easing.in(Easing.quad),
					useNativeDriver: true,
				}),
				Animated.delay(320),
			]);

		const animation = Animated.loop(
			Animated.parallel([
				animateDot(dot1Y, 0),
				animateDot(dot2Y, 140),
				animateDot(dot3Y, 280),
			]),
		);
		animation.start();
		return () => animation.stop();
	}, [reduceMotion]);

	return (
		<View
			accessible
			accessibilityLabel="En train d'écrire"
			style={{
				flexDirection: "row",
				alignItems: "center",
				height: 20,
				gap: 4,
			}}>
			{[dot1Y, dot2Y, dot3Y].map((dotY, i) => (
				<Animated.View
					key={i}
					style={{
						width: 7,
						height: 7,
						borderRadius: 3.5,
						backgroundColor: palette.muted,
						transform: [{ translateY: dotY }],
					}}
				/>
			))}
		</View>
	);
};

/** État d'envoi d'un de mes messages : en cours, envoyé, lu. */
const MessageStatus = ({ palette, pending, isRead }) => {
	if (pending) {
		return (
			<View
				accessible
				accessibilityLabel='Envoi en cours'
				style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
				<Clock size={11} color={palette.muted} />
			</View>
		);
	}
	return isRead ? (
		<View
			accessible
			accessibilityLabel='Lu'
			style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
			<CheckCheck size={14} color={palette.tint} strokeWidth={2.5} />
			<Text
				style={{
					fontSize: 11,
					lineHeight: 14,
					fontFamily: "Inter_500Medium",
					color: palette.tint,
				}}>
				Lu
			</Text>
		</View>
	) : (
		<View accessible accessibilityLabel='Envoyé'>
			<Check size={14} color={palette.muted} strokeWidth={2.5} />
		</View>
	);
};

/** Bandeau d'information au-dessus de la zone de saisie (limite, attente, lecture seule). */
const ThreadNotice = ({
	palette,
	icon: IconCmp,
	tone = "warning",
	children,
}) => (
	<View
		accessibilityLiveRegion='polite'
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 12,
			marginHorizontal: 16,
			marginVertical: 12,
			padding: 14,
			borderRadius: 12,
			backgroundColor: palette[`${tone}20`],
		}}>
		<IconCmp size={18} color={palette[tone]} />
		<Text
			style={{
				flex: 1,
				fontSize: 14,
				lineHeight: 20,
				fontFamily: "Inter_500Medium",
				color: palette.text,
			}}>
			{children}
		</Text>
	</View>
);

const MessageThreadContent = ({
	applyId,
	isReadOnly = false,
	otherPartyName,
	onTypingChange,
	receiverId = null, // Pour chats support directs (sans application)
	handleOwnKeyboard = false, // true quand utilisé dans un Actionsheet/Modal
}) => {
	const { user, accessToken, role } = useAuth();
	const { trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const [messages, setMessages] = useState([]);
	const [newMessage, setNewMessage] = useState("");
	const [loading, setLoading] = useState(false);
	const [isTyping, setIsTyping] = useState(false);
	const [isOtherPartyOnline, setIsOtherPartyOnline] = useState(false);
	const [consecutiveCandidateMessages, setConsecutiveCandidateMessages] =
		useState(0);
	const [transitionMessage, setTransitionMessage] = useState(null);
	const [showTransitionTime, setShowTransitionTime] = useState(false);
	const [textareaHeight, setTextareaHeight] = useState(40);
	const [keyboardHeight, setKeyboardHeight] = useState(0);
	const scrollViewRef = useRef(null);
	const typingTimeoutRef = useRef(null);
	const presenceChannelRef = useRef(null);
	const presenceIntervalRef = useRef(null);
	const broadcastChannelRef = useRef(null);
	const typingStopTimeoutRef = useRef(null);
	// Référence du message optimiste en attente de confirmation serveur
	const pendingOptimisticRef = useRef(null);
	const typingIndicatorAnim = useRef(new Animated.Value(0)).current;

	// Scroller automatiquement quand le clavier s'ouvre + gérer hauteur si handleOwnKeyboard
	useEffect(() => {
		const showEvent =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const hideEvent =
			Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

		const showListener = Keyboard.addListener(showEvent, (e) => {
			if (handleOwnKeyboard) {
				setKeyboardHeight(e.endCoordinates.height);
			}
		});

		const hideListener = Keyboard.addListener(hideEvent, () => {
			if (handleOwnKeyboard) {
				setKeyboardHeight(0);
			}
		});

		return () => {
			showListener.remove();
			hideListener.remove();
		};
	}, [handleOwnKeyboard]);

	// Mettre à jour la présence régulièrement + supprimer à la sortie
	useEffect(() => {
		if (!applyId || !accessToken || !user?.id) return;

		const supabase = createSupabaseClient(accessToken);

		const upsertPresence = () =>
			supabase.from("user_presence").upsert({
				user_id: user.id,
				apply_id: applyId,
				last_seen: new Date().toISOString(),
			});

		const deletePresence = () =>
			supabase
				.from("user_presence")
				.delete()
				.eq("user_id", user.id)
				.eq("apply_id", applyId)
				.then(() => {})
				.catch(() => {});

		upsertPresence();
		presenceIntervalRef.current = setInterval(upsertPresence, 3000);

		return () => {
			if (presenceIntervalRef.current)
				clearInterval(presenceIntervalRef.current);
			deletePresence();
		};
	}, [applyId, accessToken, user?.id]);

	// Gérer l'AppState (background / inactive) pour marquer hors ligne
	useEffect(() => {
		if (!applyId || !accessToken || !user?.id) return;

		const handleAppStateChange = (nextState) => {
			if (nextState === "background" || nextState === "inactive") {
				// Supprimer la présence immédiatement
				const supabase = createSupabaseClient(accessToken);
				supabase
					.from("user_presence")
					.delete()
					.eq("user_id", user.id)
					.eq("apply_id", applyId)
					.then(() => {})
					.catch(() => {});
				broadcastChannelRef.current?.send({
					type: "broadcast",
					event: "offline",
					payload: { sender_id: user.id },
				});
			} else if (nextState === "active") {
				// Restaurer la présence
				const supabase = createSupabaseClient(accessToken);
				supabase.from("user_presence").upsert({
					user_id: user.id,
					apply_id: applyId,
					last_seen: new Date().toISOString(),
				});
				broadcastChannelRef.current?.send({
					type: "broadcast",
					event: "online",
					payload: { sender_id: user.id },
				});
			}
		};

		const subscription = AppState.addEventListener(
			"change",
			handleAppStateChange,
		);
		return () => subscription.remove();
	}, [applyId, accessToken, user?.id]);

	// Log les changements de isTyping
	useEffect(() => {
		console.log("🎯 [STATE] isTyping changé en:", isTyping);
		if (onTypingChange) {
			onTypingChange(isTyping);
		}

		// Animation de l'indicateur
		if (isTyping) {
			Animated.spring(typingIndicatorAnim, {
				toValue: 1,
				useNativeDriver: true,
				friction: 8,
			}).start();
			// Scroller vers le bas pour voir la bulle
			setTimeout(() => {
				scrollViewRef.current?.scrollToEnd({ animated: true });
			}, 100);
		} else {
			Animated.timing(typingIndicatorAnim, {
				toValue: 0,
				duration: 300,
				easing: Easing.ease,
				useNativeDriver: true,
			}).start();
		}
	}, [isTyping, onTypingChange, typingIndicatorAnim]);

	// Calculer le nombre de messages consécutifs de l'utilisateur courant
	useEffect(() => {
		// Pour le support : compter pour tous les rôles ; pour les conversations normales : candidat seulement
		if (messages.length === 0 || (role !== "candidat" && !receiverId)) {
			setConsecutiveCandidateMessages(0);
			return;
		}

		// Compter les messages consécutifs de l'utilisateur depuis le dernier message de l'autre partie
		let count = 0;
		for (let i = messages.length - 1; i >= 0; i--) {
			if (messages[i].sender_id === user.id) {
				count++;
			} else {
				break;
			}
		}
		setConsecutiveCandidateMessages(count);
		console.log("📊 Messages consécutifs:", count);
	}, [messages, user.id, role, receiverId]);

	// Charger les messages
	const loadMessages = async () => {
		if (!applyId || !accessToken) return;

		try {
			const supabase = createSupabaseClient(accessToken);

			// Mettre à jour la présence de l'utilisateur sur cette conversation
			await supabase.from("user_presence").upsert({
				user_id: user.id,
				apply_id: applyId,
				last_seen: new Date().toISOString(),
			});

			const { data, error } = receiverId
				? await supabase
						.from("support_messages")
						.select("*")
						.eq("conversation_id", applyId)
						.order("created_at", { ascending: true })
				: await supabase
						.from("messages")
						.select("*")
						.eq("apply_id", applyId)
						.order("created_at", { ascending: true });

			if (error) {
				console.error("Erreur chargement messages:", error);
				return;
			}

			const newMessages = data || [];

			// Détecter si un nouveau message de l'autre personne arrive pendant qu'il tape
			if (isTyping && newMessages.length > messages.length) {
				const latestMessage = newMessages[newMessages.length - 1];
				if (latestMessage.sender_id !== user.id) {
					// Message de l'autre personne → transition
					setTransitionMessage(latestMessage);
					setShowTransitionTime(false);

					// Afficher l'heure après 300ms
					setTimeout(() => {
						setShowTransitionTime(true);
					}, 300);

					// Désactiver isTyping et transition après 800ms
					setTimeout(() => {
						setIsTyping(false);
						setTransitionMessage(null);
						setMessages(newMessages);
					}, 800);
					return;
				}
			}

			setMessages(newMessages);

			// Marquer les messages comme lus
			const unreadMessages = data?.filter(
				(msg) => msg.sender_id !== user.id && !msg.is_read,
			);
			if (unreadMessages && unreadMessages.length > 0) {
				await supabase
					.from(receiverId ? "support_messages" : "messages")
					.update({ is_read: true })
					.in(
						"id",
						unreadMessages.map((m) => m.id),
					);
			}

			// Marquer les notifications de cette conversation comme lues
			const { data: unreadNotifs } = await supabase
				.from("notifications")
				.select("id")
				.eq("recipient_id", user.id)
				.eq("entity_type", receiverId ? "support_message" : "message")
				.eq("entity_id", applyId)
				.or("is_read.is.false,is_read.is.null");
			if (unreadNotifs?.length > 0) {
				await supabase
					.from("notifications")
					.update({
						is_read: true,
						read_at: new Date().toISOString(),
					})
					.in(
						"id",
						unreadNotifs.map((n) => n.id),
					);
			}
		} catch (error) {
			console.error("Erreur:", error);
		}
	};

	// Envoyer un message
	const sendMessage = async () => {
		if (!newMessage.trim() || loading || isReadOnly) return;

		// Vérifier les restrictions pour les candidats (conversations normales)
		if (role === "candidat" && !receiverId) {
			// Si aucun message, le candidat ne peut pas initier la conversation
			if (messages.length === 0) {
				console.log(
					"⚠️ Le candidat ne peut pas initier la conversation",
				);
				return;
			}
			// Si déjà 3 messages consécutifs, bloquer
			if (consecutiveCandidateMessages >= 3) {
				console.log("⚠️ Limite de 3 messages consécutifs atteinte");
				return;
			}
		}

		// Support chat : limite 3 messages consécutifs sans réponse du support (tous rôles)
		if (receiverId && consecutiveCandidateMessages >= 3) {
			console.log("⚠️ Limite de 3 messages consécutifs support atteinte");
			return;
		}

		// ── Optimistic update immédiat ──────────────────────────────────────────────
		// Afficher le message AVANT l'envoi réseau pour éliminer tout délai perçu
		const content = newMessage.trim();
		const tempId = `temp_${Date.now()}`;
		const optimisticMsg = {
			id: tempId,
			...(receiverId
				? { conversation_id: applyId }
				: { apply_id: applyId }),
			sender_id: user.id,
			content,
			created_at: new Date().toISOString(),
			is_read: false,
		};
		pendingOptimisticRef.current = tempId;
		setNewMessage("");
		setMessages((prev) => [...prev, optimisticMsg]);
		scrollViewRef.current?.scrollToEnd({ animated: true });

		setLoading(true);
		try {
			const supabase = createSupabaseClient(accessToken);

			// Arrêter l'indicateur de saisie ET le timeout
			if (typingTimeoutRef.current) {
				clearTimeout(typingTimeoutRef.current);
				typingTimeoutRef.current = null;
			}

			if (presenceChannelRef.current) {
				console.log("📤 [SEND] Arrêt de l'indicateur de saisie");
				await presenceChannelRef.current.track({
					typing: false,
					user_id: user.id,
				});
			} else {
				console.log("⚠️ [SEND] Pas de channel Presence disponible");
			}
			broadcastChannelRef.current?.send({
				type: "broadcast",
				event: "typing_stop",
				payload: { sender_id: user.id },
			});

			const { data: insertedMessage, error } = await supabase
				.from(receiverId ? "support_messages" : "messages")
				.insert(
					receiverId
						? {
								conversation_id: applyId,
								sender_id: user.id,
								content,
							}
						: {
								apply_id: applyId,
								sender_id: user.id,
								content,
							},
				)
				.select()
				.single();

			if (error) {
				console.error("❌ Erreur envoi message:", error);
				// Rollback : retirer le message optimiste et restituer le texte
				setMessages((prev) => prev.filter((m) => m.id !== tempId));
				pendingOptimisticRef.current = null;
				setNewMessage(content);
				return;
			}
			trackActivity("send_message");
			// Remplacer le message optimiste par le vrai (si Realtime ne l'a pas déjà fait)
			setMessages((prev) =>
				prev.map((m) => (m.id === tempId ? insertedMessage : m)),
			);
			pendingOptimisticRef.current = null;

			// ── Support chat (receiverId fourni directement) ──────────────
			if (receiverId) {
				// Broadcaster le nouveau message pour l'interlocuteur en temps réel
				broadcastChannelRef.current?.send({
					type: "broadcast",
					event: "new_message",
					payload: { message: insertedMessage },
				});

				// Pas de lookup applications, pas de màj notification sur apply
				try {
					const { data: presenceData } = await supabase
						.from("user_presence")
						.select("apply_id")
						.eq("user_id", receiverId)
						.eq("apply_id", applyId)
						.gte(
							"last_seen",
							new Date(Date.now() - 5000).toISOString(),
						)
						.single();

					if (!presenceData) {
						await supabase.from("notifications").insert({
							recipient_id: receiverId,
							type: "support_message",
							title: "Support WeSafe",
							entity_type: "support_message",
							entity_id: applyId,
							body: "Nouveau message",
							is_read: false,
						});
					}
				} catch (notifError) {
					console.warn("⚠️ Notif support:", notifError);
				}
				return;
			}

			// ── Conversation normale (lookup applications) ─────────────────
			// Récupérer l'apply pour trouver le destinataire et vérifier sa présence
			const { data: applyData, error: applyError } = await supabase
				.from("applications")
				.select(
					"candidate_id, job:jobs(company_id, title), candidate:profiles!candidate_id(firstname, lastname)",
				)
				.eq("id", applyId)
				.maybeSingle();

			if (applyError || !applyData) {
				if (applyError)
					console.error("❌ Erreur récupération apply:", applyError);
				return;
			}

			const notifReceiverId =
				user.id === applyData.candidate_id
					? applyData.job.company_id
					: applyData.candidate_id;

			// Vérifier si le destinataire est présent sur le screen application
			const { data: presenceData } = await supabase
				.from("user_presence")
				.select("apply_id")
				.eq("user_id", notifReceiverId)
				.eq("apply_id", applyId)
				.gte("last_seen", new Date(Date.now() - 5000).toISOString())
				.single();

			const isReceiverPresent = !!presenceData;
			console.log(
				"👁️ Check présence destinataire:",
				notifReceiverId,
				"sur apply:",
				applyId,
				"présent:",
				isReceiverPresent,
			);

			// Mettre à jour updated_at de la candidature ET le flag de notification
			// Si le candidat envoie un message, on notifie le pro (company_notification)
			// Si le pro envoie un message, on notifie le candidat (candidate_notification)
			// SAUF si le destinataire est présent sur le screen
			let notificationUpdate = {};
			if (!isReceiverPresent) {
				notificationUpdate =
					role === "candidat"
						? { company_notification: true }
						: { candidate_notification: true };
				console.log(
					"📨 Message envoyé - role:",
					role,
					"destinataire absent, notificationUpdate:",
					notificationUpdate,
				);
			} else {
				console.log(
					"⏩ Message envoyé - role:",
					role,
					"destinataire présent, notification non mise à jour",
				);
			}

			const { data: updateData, error: updateError } = await supabase
				.from("applications")
				.update({
					updated_at: new Date().toISOString(),
					...notificationUpdate,
				})
				.eq("id", applyId)
				.select();

			if (updateError) {
				console.error("❌ Erreur update notification:", updateError);
			} else {
				console.log(
					"✅ Application UPDATE effectué:",
					updateData?.[0]?.id,
					"candidate_notification:",
					updateData?.[0]?.candidate_notification,
					"company_notification:",
					updateData?.[0]?.company_notification,
				);
			}

			// Vider l'input immédiatement après l'envoi réussi
			// Ne déclenche pas handleTyping car on a déjà envoyé typing=false

			const jobTitle = applyData?.job?.title || "Offre d'emploi";
			const candidateName = applyData?.candidate
				? `${applyData.candidate.firstname || ""} ${applyData.candidate.lastname || ""}`.trim()
				: "Candidat";

			// Titre différent selon le destinataire
			const notificationTitle =
				notifReceiverId === applyData.candidate_id
					? jobTitle // Pour le candidat : titre du poste
					: `${candidateName} - ${jobTitle}`; // Pour le pro : nom du candidat - titre du poste

			// Créer ou mettre à jour une notification groupée
			try {
				// Vérifier la présence du destinataire via une table de présence
				const { data: presenceData } = await supabase
					.from("user_presence")
					.select("apply_id")
					.eq("user_id", notifReceiverId)
					.eq("apply_id", applyId)
					.gte("last_seen", new Date(Date.now() - 5000).toISOString()) // Actif dans les 5 dernières secondes
					.single();

				// Si le destinataire est actif sur cette conversation, ne pas créer de notification
				if (presenceData) {
					console.log(
						"⏩ Notification ignorée - destinataire actif sur la conversation",
					);
					return;
				}

				// Supprimer toutes les anciennes notifications de cette conversation
				// Utiliser RPC pour contourner les restrictions RLS
				const { error: deleteAllError } = await supabase.rpc(
					"delete_conversation_notifications",
					{
						p_recipient_id: notifReceiverId,
						p_apply_id: applyId,
					},
				);

				if (deleteAllError) {
					console.error(
						"❌ Erreur suppression anciennes notifications:",
						deleteAllError,
					);
				} else {
					console.log(
						"🗑️ Anciennes notifications supprimées pour cette conversation",
					);
				}

				// Compter les messages NON LUS de l'expéditeur dans cette conversation
				const { data: unreadMessages } = await supabase
					.from("messages")
					.select("id, created_at, is_read")
					.eq("apply_id", applyId)
					.eq("sender_id", user.id)
					.or("is_read.is.false,is_read.is.null")
					.order("created_at", { ascending: false });

				const messageCount = unreadMessages?.length || 0;

				const notificationBody =
					messageCount > 1
						? `${messageCount} nouveaux messages`
						: "Nouveau message";

				console.log("📊 Messages non lus:", messageCount);

				// Créer une nouvelle notification
				const { data: newNotif, error: insertError } = await supabase
					.from("notifications")
					.insert({
						recipient_id: notifReceiverId,
						type: "message",
						title: notificationTitle,
						entity_type: "message",
						entity_id: applyId,
						body: notificationBody,
						is_read: false,
					})
					.select();

				if (insertError) {
					console.error(
						"❌ Erreur création notification:",
						insertError,
					);
				} else {
					console.log(
						"🔔 Notification créée:",
						notificationBody,
						newNotif,
					);
				}
			} catch (notifError) {
				console.error("⚠️ Erreur notification:", notifError);
				// Ne pas bloquer l'envoi du message si la notification échoue
			}

			// Ne pas recharger - le realtime va ajouter le message automatiquement
		} catch (error) {
			console.error("Erreur:", error);
		} finally {
			setLoading(false);
		}
	};

	// Capitalise la première lettre et celle après chaque point
	const autoCapitalize = (text) => {
		if (!text) return text;
		return text.replace(
			/(^|[.!?]\s+)([a-zàâäéèêëîïôöùûüç])/g,
			(_, sep, char) => sep + char.toUpperCase(),
		);
	};

	// Signaler qu'on est en train d'écrire
	const handleTyping = (text) => {
		setNewMessage(autoCapitalize(text));

		if (isReadOnly) {
			console.log("⚠️ [TYPING] Mode lecture seule - pas de tracking");
			return;
		}

		if (!presenceChannelRef.current) {
			console.log("⚠️ [TYPING] Channel Presence non disponible");
			return;
		}

		// Si le texte est vide et qu'il n'y a pas de timeout actif, c'est probablement après un envoi
		// Ne pas envoyer typing=false car on l'a déjà fait dans sendMessage
		if (text.length === 0 && !typingTimeoutRef.current) {
			console.log("🛑 [TYPING] Champ vidé après envoi - pas d'action");
			return;
		}

		// Signaler qu'on écrit
		if (text.length > 0) {
			console.log("⌨️ [TYPING] Envoi typing=true, user_id:", user.id);
			presenceChannelRef.current
				?.track({
					typing: true,
					user_id: user.id,
				})
				.catch((err) =>
					console.error("❌ [TYPING] Erreur track:", err),
				);
			broadcastChannelRef.current?.send({
				type: "broadcast",
				event: "typing",
				payload: { sender_id: user.id },
			});

			// Arrêter l'indicateur après 3 secondes d'inactivité
			if (typingTimeoutRef.current) {
				clearTimeout(typingTimeoutRef.current);
			}
			typingTimeoutRef.current = setTimeout(() => {
				if (presenceChannelRef.current) {
					console.log("⏱️ [TYPING] Timeout - envoi typing=false");
					presenceChannelRef.current.track({
						typing: false,
						user_id: user.id,
					});
				}
				broadcastChannelRef.current?.send({
					type: "broadcast",
					event: "typing_stop",
					payload: { sender_id: user.id },
				});
				typingTimeoutRef.current = null;
			}, 3000);
		} else {
			// L'utilisateur a supprimé tout le texte manuellement
			console.log(
				"🛑 [TYPING] Champ vide manuellement - envoi typing=false",
			);
			if (typingTimeoutRef.current) {
				clearTimeout(typingTimeoutRef.current);
				typingTimeoutRef.current = null;
			}
			presenceChannelRef.current?.track({
				typing: false,
				user_id: user.id,
			});
			broadcastChannelRef.current?.send({
				type: "broadcast",
				event: "typing_stop",
				payload: { sender_id: user.id },
			});
		}
	};

	// Écouter les nouveaux messages en temps réel
	useEffect(() => {
		if (!applyId || !accessToken) return;

		loadMessages();

		const msgTable = receiverId ? "support_messages" : "messages";
		const msgFilter = receiverId
			? `conversation_id=eq.${applyId}`
			: `apply_id=eq.${applyId}`;

		const supabase = createSupabaseClient(accessToken);
		const channel = supabase
			.channel(`${msgTable}:${applyId}`)
			.on(
				"postgres_changes",
				{
					event: "INSERT",
					schema: "public",
					table: msgTable,
					filter: msgFilter,
				},
				async (payload) => {
					console.log("Nouveau message reçu:", payload);
					const newMsg = payload.new;

					// Si c'est un message de l'autre personne, désactiver immédiatement l'indicateur de saisie
					if (newMsg.sender_id !== user.id) {
						console.log("📨 Message reçu → désactivation isTyping");
						setIsTyping(false);
						if (typingTimeoutRef.current) {
							clearTimeout(typingTimeoutRef.current);
						}
					}

					// Si le message n'est pas de moi et n'est pas déjà lu, le marquer comme lu
					if (newMsg.sender_id !== user.id && !newMsg.is_read) {
						await supabase
							.from(msgTable)
							.update({ is_read: true })
							.eq("id", newMsg.id);

						// Ajouter le message avec is_read = true (dédoublonnage par id)
						setMessages((prevMessages) => {
							if (prevMessages.some((m) => m.id === newMsg.id))
								return prevMessages;
							return [
								...prevMessages,
								{ ...newMsg, is_read: true },
							];
						});
					} else if (newMsg.sender_id === user.id) {
						// Mon propre message : remplacer le message optimiste temporaire
						setMessages((prevMessages) => {
							if (prevMessages.some((m) => m.id === newMsg.id))
								return prevMessages;
							const tempIdx = prevMessages.findIndex(
								(m) =>
									typeof m.id === "string" &&
									m.id.startsWith("temp_"),
							);
							if (tempIdx !== -1) {
								const next = [...prevMessages];
								next[tempIdx] = newMsg;
								pendingOptimisticRef.current = null;
								return next;
							}
							return [...prevMessages, newMsg];
						});
					} else {
						// Message reçu d'un autre utilisateur (dédoublonnage par id)
						setMessages((prevMessages) => {
							if (prevMessages.some((m) => m.id === newMsg.id))
								return prevMessages;
							return [...prevMessages, newMsg];
						});
					}
				},
			)
			.on(
				"postgres_changes",
				{
					event: "UPDATE",
					schema: "public",
					table: msgTable,
					filter: msgFilter,
				},
				(payload) => {
					console.log("Message mis à jour:", payload);
					// Mettre à jour le message dans le state
					setMessages((prevMessages) =>
						prevMessages.map((msg) =>
							msg.id === payload.new.id ? payload.new : msg,
						),
					);
				},
			)
			.subscribe();

		return () => {
			supabase.removeChannel(channel);
		};
	}, [applyId, accessToken, user.id, receiverId]);

	// Polling de secours pour le chat support (au cas où le realtime ne reçoit pas les messages de l'admin)
	useEffect(() => {
		if (!receiverId || !applyId || !accessToken) return;

		const pollingInterval = setInterval(async () => {
			try {
				const supabase = createSupabaseClient(accessToken);
				const { data, error } = await supabase
					.from("support_messages")
					.select("*")
					.eq("conversation_id", applyId)
					.order("created_at", { ascending: true });

				if (error || !data) return;

				// Marquer en base les messages reçus non lus
				const unread = data.filter(
					(msg) => msg.sender_id !== user.id && !msg.is_read,
				);
				if (unread.length > 0) {
					supabase
						.from("support_messages")
						.update({ is_read: true })
						.in(
							"id",
							unread.map((m) => m.id),
						)
						.then(() => {})
						.catch(() => {});
				}

				// Construire la liste finale avec is_read forcé à true pour les messages reçus
				const normalized = data.map((msg) =>
					msg.sender_id !== user.id ? { ...msg, is_read: true } : msg,
				);

				setMessages((prev) => {
					// Ne mettre à jour que s'il y a de nouveaux messages
					if (normalized.length <= prev.length) return prev;
					setTimeout(
						() =>
							scrollViewRef.current?.scrollToEnd({
								animated: true,
							}),
						50,
					);
					return normalized;
				});
			} catch (_) {}
		}, 5000);

		return () => clearInterval(pollingInterval);
	}, [receiverId, applyId, accessToken]);

	// Channel broadcast pour les typing events + online/offline + new_message
	useEffect(() => {
		if (!applyId || !accessToken || !user?.id) return;

		const supabase = createSupabaseClient(accessToken);
		const broadcastChannel = supabase
			.channel(`conv-${applyId}`)
			.on("broadcast", { event: "typing" }, (payload) => {
				if (payload.payload?.sender_id === user.id) return;
				setIsTyping(true);
				if (typingStopTimeoutRef.current)
					clearTimeout(typingStopTimeoutRef.current);
				typingStopTimeoutRef.current = setTimeout(() => {
					setIsTyping(false);
				}, 3500);
			})
			.on("broadcast", { event: "typing_stop" }, (payload) => {
				if (payload.payload?.sender_id === user.id) return;
				if (typingStopTimeoutRef.current)
					clearTimeout(typingStopTimeoutRef.current);
				setIsTyping(false);
			})
			.on("broadcast", { event: "online" }, (payload) => {
				if (payload.payload?.sender_id === user.id) return;
				setIsOtherPartyOnline(true);
			})
			.on("broadcast", { event: "offline" }, (payload) => {
				if (payload.payload?.sender_id === user.id) return;
				setIsOtherPartyOnline(false);
			})
			.on("broadcast", { event: "new_message" }, (payload) => {
				if (payload.payload?.message?.sender_id === user.id) return;
				const newMsg = payload.payload?.message;
				if (!newMsg) return;
				setIsTyping(false);
				if (typingStopTimeoutRef.current)
					clearTimeout(typingStopTimeoutRef.current);
				setMessages((prev) => {
					if (prev.some((m) => m.id === newMsg.id)) return prev;
					return [...prev, { ...newMsg, is_read: true }];
				});
				setTimeout(
					() =>
						scrollViewRef.current?.scrollToEnd({ animated: true }),
					50,
				);
				// Marquer comme lu
				const sup = createSupabaseClient(accessToken);
				sup.from(receiverId ? "support_messages" : "messages")
					.update({ is_read: true })
					.eq("id", newMsg.id)
					.then(() => {})
					.catch(() => {});
			})
			.subscribe((status) => {
				if (status === "SUBSCRIBED") {
					broadcastChannelRef.current = broadcastChannel;
					// Annoncer qu'on est en ligne dès la connexion
					broadcastChannel.send({
						type: "broadcast",
						event: "online",
						payload: { sender_id: user.id },
					});
				}
			});

		return () => {
			// Annoncer qu'on quitte avant de fermer le channel
			broadcastChannelRef.current?.send({
				type: "broadcast",
				event: "offline",
				payload: { sender_id: user.id },
			});
			broadcastChannelRef.current = null;
			if (typingStopTimeoutRef.current)
				clearTimeout(typingStopTimeoutRef.current);
			supabase.removeChannel(broadcastChannel);
		};
	}, [applyId, accessToken, user?.id]);

	// Écouter l'indicateur de saisie (Presence - conversations normales)
	useEffect(() => {
		if (!applyId || !accessToken) {
			console.log("⚠️ [PRESENCE] Manque applyId ou accessToken");
			return;
		}

		console.log(
			"🔌 [PRESENCE] Initialisation channel pour apply_id:",
			applyId,
		);
		console.log("👤 [PRESENCE] Mon user_id:", user.id);

		const supabase = createSupabaseClient(accessToken);
		const presenceChannel = supabase.channel(`presence:${applyId}`);

		presenceChannel
			.on("presence", { event: "sync" }, () => {
				const state = presenceChannel.presenceState();
				console.log(
					"👥 [PRESENCE SYNC] État complet:",
					JSON.stringify(state, null, 2),
				);

				// Vérifier si quelqu'un d'autre est en train d'écrire
				const someoneTyping = Object.values(state).some((presences) =>
					presences.some((presence) => {
						const isOtherUser = presence.user_id !== user.id;
						const isTyping = presence.typing === true;
						if (isOtherUser && isTyping) {
							console.log(
								"✍️ [PRESENCE] Autre utilisateur est en train d'écrire:",
								presence.user_id,
							);
						}
						return isTyping && isOtherUser;
					}),
				);
				console.log(
					someoneTyping
						? "✅ [PRESENCE] Affichage indicateur"
						: "❌ [PRESENCE] Pas d'indicateur",
				);
				setIsTyping(someoneTyping);
			})
			.subscribe(async (status) => {
				console.log("📡 [PRESENCE] Status:", status);
				if (status === "SUBSCRIBED") {
					console.log(
						"✅ [PRESENCE] Souscription réussie - stockage du channel",
					);
					// Stocker le channel dans la ref une fois souscrit
					presenceChannelRef.current = presenceChannel;
					const trackResult = await presenceChannel.track({
						typing: false,
						user_id: user.id,
					});
					console.log("📍 [PRESENCE] Track initial:", trackResult);
				} else if (status === "CHANNEL_ERROR") {
					console.error("❌ [PRESENCE] Erreur de channel");
				} else if (status === "TIMED_OUT") {
					console.error("⏰ [PRESENCE] Timeout");
				} else if (status === "CLOSED") {
					console.log("🔒 [PRESENCE] Channel fermé");
				}
			});

		return () => {
			console.log("🧹 [PRESENCE] Nettoyage du channel");
			presenceChannelRef.current = null;
			supabase.removeChannel(presenceChannel);
		};
	}, [applyId, accessToken, user.id]);

	// Auto-scroll au dernier message
	useEffect(() => {
		if (messages.length > 0) {
			setTimeout(() => {
				scrollViewRef.current?.scrollToEnd({ animated: true });
			}, 100);
		}
	}, [messages]);

	const formatTime = (date) => {
		const d = new Date(date);
		const today = new Date();
		const isToday = d.toDateString() === today.toDateString();

		if (isToday) {
			return d.toLocaleTimeString("fr-FR", {
				hour: "2-digit",
				minute: "2-digit",
			});
		}
		return d.toLocaleDateString("fr-FR", {
			day: "2-digit",
			month: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		});
	};

	// ── Rendu
	const palette = isDark ? Colors.dark : Colors.light;
	const canSend = !!newMessage.trim() && !loading;

	/** Bulle (mienne en violet à droite, celle de l'autre en carte à gauche). */
	const bubbleStyle = (isMine, startsGroup, endsGroup) => ({
		paddingHorizontal: 14,
		paddingVertical: 9,
		borderRadius: 18,
		// Coins resserrés côté expéditeur pour lier visuellement les bulles d'un même groupe
		...(isMine
			? {
					borderTopRightRadius: startsGroup ? 18 : 6,
					borderBottomRightRadius: endsGroup ? 18 : 6,
					backgroundColor: palette.tint,
				}
			: {
					borderTopLeftRadius: startsGroup ? 18 : 6,
					borderBottomLeftRadius: endsGroup ? 18 : 6,
					backgroundColor: palette.cardBackground,
					borderWidth: 1,
					borderColor: palette.border,
				}),
	});

	const renderComposerArea = () => {
		// Support chat : limite 3 messages consécutifs sans réponse du support (tous rôles)
		if (receiverId && consecutiveCandidateMessages >= 3) {
			return (
				<ThreadNotice palette={palette} icon={Hourglass}>
					Vous avez envoyé 3 messages. Le support WeSafe vous répondra
					avant que vous puissiez en écrire d'autres.
				</ThreadNotice>
			);
		}

		// Candidat sans messages : attendre que le pro initie (hors support)
		if (role === "candidat" && messages.length === 0 && !receiverId) {
			return (
				<ThreadNotice palette={palette} icon={Hourglass} tone='info'>
					Le recruteur doit ouvrir la discussion. Vous pourrez
					répondre dès son premier message.
				</ThreadNotice>
			);
		}

		// Candidat ayant atteint la limite de 3 messages (hors support)
		if (
			role === "candidat" &&
			consecutiveCandidateMessages >= 3 &&
			!receiverId
		) {
			return (
				<ThreadNotice palette={palette} icon={Hourglass}>
					Vous avez envoyé 3 messages. Attendez la réponse du
					recruteur pour en écrire d'autres.
				</ThreadNotice>
			);
		}

		// Zone de saisie normale
		return (
			<View
				style={{
					paddingHorizontal: 12,
					paddingTop: 8,
					paddingBottom: 10,
					backgroundColor: palette.background,
					borderTopWidth: 1,
					borderTopColor: palette.border,
				}}>
				{newMessage.length >= 400 && (
					<Text
						style={{
							alignSelf: "flex-end",
							marginRight: 52,
							marginBottom: 4,
							fontSize: 12,
							lineHeight: 16,
							color:
								newMessage.length >= 500
									? palette.danger
									: palette.muted,
						}}>
						{newMessage.length}/500
					</Text>
				)}
				<View
					style={{
						flexDirection: "row",
						alignItems: "flex-end",
						gap: 8,
					}}>
					<View
						style={{
							flex: 1,
							minHeight: 40,
							borderRadius: 20,
							borderWidth: 1,
							borderColor: palette.border,
							backgroundColor: palette.cardBackground,
							paddingHorizontal: 14,
							justifyContent: "center",
						}}>
						<TextInput
							placeholder='Message'
							placeholderTextColor={palette.muted50}
							value={newMessage}
							onChangeText={handleTyping}
							maxLength={500}
							multiline
							accessibilityLabel='Votre message'
							textAlignVertical='center'
							style={{
								maxHeight: 112,
								paddingTop: Platform.OS === "ios" ? 9 : 6,
								paddingBottom: Platform.OS === "ios" ? 9 : 6,
								fontSize: 16,
								lineHeight: 21,
								fontFamily: "Inter_400Regular",
								color: palette.text,
							}}
						/>
					</View>
					<PressableScale
						onPress={sendMessage}
						disabled={!canSend}
						pressedScale={0.9}
						hitSlop={6}
						accessibilityRole='button'
						accessibilityLabel='Envoyer'
						accessibilityState={{ disabled: !canSend }}
						style={{
							width: 36,
							height: 36,
							marginBottom: 2,
							borderRadius: 18,
							backgroundColor: canSend
								? palette.tint
								: palette.muted20,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<ArrowUp
							size={20}
							color={canSend ? "#FFFFFF" : palette.muted}
							strokeWidth={2.5}
						/>
					</PressableScale>
				</View>
			</View>
		);
	};

	return (
		<View style={{ flex: 1, paddingBottom: keyboardHeight }}>
			{/* Liste des messages */}
			<ScrollView
				ref={scrollViewRef}
				style={{ flex: 1, backgroundColor: palette.background }}
				contentContainerStyle={{
					paddingHorizontal: 16,
					paddingVertical: 12,
					flexGrow: 1,
				}}
				keyboardShouldPersistTaps='handled'
				keyboardDismissMode='interactive'
				onLayout={() => {
					scrollViewRef.current?.scrollToEnd({ animated: true });
				}}
				onContentSizeChange={() => {
					scrollViewRef.current?.scrollToEnd({ animated: true });
				}}>
				{messages.length === 0 ? (
					<View
						style={{
							flex: 1,
							justifyContent: "center",
							alignItems: "center",
							gap: 8,
							padding: 24,
						}}>
						<View
							style={{
								width: 64,
								height: 64,
								borderRadius: 32,
								backgroundColor: palette.tint20,
								justifyContent: "center",
								alignItems: "center",
								marginBottom: 8,
							}}>
							<MessageCircle size={28} color={palette.tint} />
						</View>
						<Text
							accessibilityRole='header'
							style={{
								fontSize: 20,
								lineHeight: 25,
								letterSpacing: -0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
								textAlign: "center",
							}}>
							Aucun message
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							{!isReadOnly
								? `Commencez la conversation avec ${otherPartyName}.`
								: "Aucun message pour le moment."}
						</Text>
					</View>
				) : (
					messages.map((message, i) => {
						const isMyMessage = message.sender_id === user.id;
						const prev = messages[i - 1];
						const next = messages[i + 1];
						const time = new Date(message.created_at).getTime();
						const newDay =
							!prev ||
							!isSameDay(prev.created_at, message.created_at);
						const startsGroup =
							newDay ||
							prev.sender_id !== message.sender_id ||
							time - new Date(prev.created_at).getTime() >
								GROUP_GAP_MS;
						const endsGroup =
							!next ||
							next.sender_id !== message.sender_id ||
							!isSameDay(next.created_at, message.created_at) ||
							new Date(next.created_at).getTime() - time >
								GROUP_GAP_MS;
						const pending = String(message.id).startsWith("temp_");

						return (
							<View key={message.id}>
								{/* Séparateur de jour */}
								{newDay && (
									<Text
										accessibilityRole='header'
										style={{
											alignSelf: "center",
											marginTop: i === 0 ? 4 : 16,
											marginBottom: 8,
											fontSize: 12,
											lineHeight: 16,
											letterSpacing: 0.2,
											fontFamily: "Inter_600SemiBold",
											color: palette.muted,
										}}>
										{dayLabel(message.created_at)}
									</Text>
								)}
								<View
									style={{
										marginTop: newDay
											? 0
											: startsGroup
												? 12
												: 2,
										maxWidth: "80%",
										alignSelf: isMyMessage
											? "flex-end"
											: "flex-start",
										alignItems: isMyMessage
											? "flex-end"
											: "flex-start",
									}}>
									<View
										accessible
										accessibilityLabel={`${isMyMessage ? "Vous" : otherPartyName || "Interlocuteur"}, ${timeLabel(message.created_at)} : ${message.content}`}
										style={[
											bubbleStyle(
												isMyMessage,
												startsGroup,
												endsGroup,
											),
											{ opacity: pending ? 0.7 : 1 },
										]}>
										<Text
											selectable
											style={{
												fontSize: 16,
												lineHeight: 21,
												color: isMyMessage
													? "#FFFFFF"
													: palette.text,
											}}>
											{message.content}
										</Text>
									</View>
									{endsGroup && (
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 4,
												marginTop: 4,
												paddingHorizontal: 4,
											}}>
											<Text
												style={{
													fontSize: 11,
													lineHeight: 14,
													color: palette.muted,
												}}>
												{timeLabel(message.created_at)}
											</Text>
											{isMyMessage && !receiverId && (
												<MessageStatus
													palette={palette}
													pending={pending}
													isRead={message.is_read}
												/>
											)}
										</View>
									)}
								</View>
							</View>
						);
					})
				)}
				{/* Indicateur de saisie animé */}
				{isTyping && !isReadOnly && (
					<Animated.View
						style={{
							marginTop: 12,
							maxWidth: "80%",
							alignSelf: "flex-start",
							opacity: typingIndicatorAnim,
							transform: [
								{
									translateY: typingIndicatorAnim.interpolate(
										{
											inputRange: [0, 1],
											outputRange: [12, 0],
										},
									),
								},
							],
						}}>
						<View style={bubbleStyle(false, true, true)}>
							{transitionMessage ? (
								<Text
									style={{
										fontSize: 16,
										lineHeight: 21,
										color: palette.text,
									}}>
									{transitionMessage.content}
								</Text>
							) : (
								<TypingAnimation palette={palette} />
							)}
						</View>
						{transitionMessage && showTransitionTime && (
							<Text
								style={{
									marginTop: 4,
									paddingHorizontal: 4,
									fontSize: 11,
									lineHeight: 14,
									color: palette.muted,
								}}>
								{timeLabel(transitionMessage.created_at)}
							</Text>
						)}
					</Animated.View>
				)}
			</ScrollView>

			{/* Zone de saisie */}
			{!isReadOnly && renderComposerArea()}

			{isReadOnly && (
				<ThreadNotice palette={palette} icon={Lock} tone='danger'>
					Conversation en lecture seule : la candidature a été
					refusée.
				</ThreadNotice>
			)}
		</View>
	);
};

// Messagerie déverrouillée par Face ID / empreinte / code du téléphone :
// rien n'est chargé (messages, présence, lus) avant le déverrouillage.
const MessageThread = (props) => (
	<SensitiveGate
		title='Messagerie protégée'
		message='Déverrouillez pour afficher vos messages.'
		prompt='Afficher vos messages'>
		<MessageThreadContent {...props} />
	</SensitiveGate>
);

export default MessageThread;
