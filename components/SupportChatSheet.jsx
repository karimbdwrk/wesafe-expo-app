/**
 * Feuille « Support WeSafe » : chat en temps réel avec le superadmin
 * (support_conversations / support_messages, via MessageThread).
 * Même présentation que la feuille de support du dashboard entreprise ;
 * utilisée par l'espace centre (offres Plus et Premium).
 */
import React, { useEffect, useState } from "react";
import { Dimensions, View } from "react-native";
import Constants from "expo-constants";
import { X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import PressableScale from "@/components/PressableScale";
import MessageThread from "@/components/MessageThread";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useNotifications } from "@/context/NotificationsContext";
import { createSupabaseClient } from "@/lib/supabase";
import { OPEN_SUPPORT_CHAT } from "@/utils/activityEvents";

const { SUPERADMIN_ID } = Constants.expoConfig.extra;
const SCREEN_HEIGHT = Dimensions.get("window").height;

/** Nombre de messages du support non lus (0 sans conversation). */
export const fetchSupportUnread = async (accessToken, userId) => {
	if (!accessToken || !userId) return 0;
	try {
		const supabase = createSupabaseClient(accessToken);
		const { data: conv } = await supabase
			.from("support_conversations")
			.select("id")
			.eq("user_id", userId)
			.maybeSingle();
		if (!conv?.id) return 0;
		const { count } = await supabase
			.from("support_messages")
			.select("id", { count: "exact", head: true })
			.eq("conversation_id", conv.id)
			.neq("sender_id", userId)
			.or("is_read.is.false,is_read.is.null");
		return count ?? 0;
	} catch (e) {
		return 0;
	}
};

export default function SupportChatSheet({ palette, isOpen, onClose }) {
	const { user, accessToken } = useAuth();
	const { trackActivity } = useDataContext();
	const { refreshNotifications } = useNotifications();
	const [convId, setConvId] = useState(null);

	// À l'ouverture : conversation créée au besoin, notifications lues
	useEffect(() => {
		if (!isOpen || !user?.id || !accessToken) return;
		(async () => {
			try {
				const supabase = createSupabaseClient(accessToken);
				const { data, error } = await supabase
					.from("support_conversations")
					.upsert({ user_id: user.id }, { onConflict: "user_id" })
					.select("id")
					.single();
				if (!error && data?.id) setConvId(data.id);
				await supabase
					.from("notifications")
					.update({ is_read: true, read_at: new Date().toISOString() })
					.eq("recipient_id", user.id)
					.eq("type", "support_message");
				await refreshNotifications?.();
			} catch (e) {
				console.error("Conversation support :", e);
			}
		})();
		trackActivity(OPEN_SUPPORT_CHAT);
	}, [isOpen, user?.id, accessToken]);

	return (
		<Actionsheet isOpen={isOpen} onClose={onClose}>
			<ActionsheetBackdrop />
			<ActionsheetContent
				style={{
					padding: 0,
					borderWidth: 0,
					backgroundColor: palette.background,
				}}>
				<View style={{ height: SCREEN_HEIGHT * 0.85, width: "100%" }}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator
							style={{ backgroundColor: palette.border }}
						/>
					</ActionsheetDragIndicatorWrapper>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							paddingHorizontal: 20,
							paddingVertical: 12,
							borderBottomWidth: 1,
							borderBottomColor: palette.border,
						}}>
						<View style={{ gap: 2 }}>
							<Text
								style={{
									fontSize: 17,
									lineHeight: 22,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								Support WeSafe
							</Text>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								Réponse généralement sous quelques heures
							</Text>
						</View>
						<PressableScale
							onPress={onClose}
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
					{isOpen && convId && SUPERADMIN_ID ? (
						<MessageThread
							applyId={convId}
							receiverId={SUPERADMIN_ID}
							otherPartyName='Support WeSafe'
							handleOwnKeyboard={true}
						/>
					) : null}
				</View>
			</ActionsheetContent>
		</Actionsheet>
	);
}
