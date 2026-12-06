import React, { useState, useCallback } from "react";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { SectionHeader } from "@/components/HomeSection";

import {
	Briefcase,
	CheckCircle,
	FileText,
	MessageCircle,
	ChevronRight,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";

const ApplicationsBlock = () => {
	const router = useRouter();
	const { user, accessToken } = useAuth();
	const { isDark } = useTheme();

	const [selectedCount, setSelectedCount] = useState(0);
	const [contractCount, setContractCount] = useState(0);
	const [totalUnread, setTotalUnread] = useState(0);

	const loadData = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		try {
			const supabase = createSupabaseClient(accessToken);

			const { data: apps } = await supabase
				.from("applications")
				.select("id, current_status")
				.eq("candidate_id", user.id)
				.in("current_status", [
					"selected",
					"contract_sent",
					"contract_signed_candidate",
					"contract_signed_pro",
				]);

			if (!apps) return;

			setSelectedCount(
				apps.filter((a) => a.current_status === "selected").length,
			);
			setContractCount(
				apps.filter((a) =>
					[
						"contract_sent",
						"contract_signed_candidate",
						"contract_signed_pro",
					].includes(a.current_status),
				).length,
			);

			if (apps.length > 0) {
				const { count } = await supabase
					.from("messages")
					.select("*", { count: "exact", head: true })
					.in(
						"apply_id",
						apps.map((a) => a.id),
					)
					.neq("sender_id", user.id)
					.eq("is_read", false);
				setTotalUnread(count || 0);
			} else {
				setTotalUnread(0);
			}
		} catch (e) {
			console.error("ApplicationsBlock error:", e);
		}
	}, [user?.id, accessToken]);

	useFocusEffect(
		useCallback(() => {
			loadData();
		}, [loadData]),
	);

	if (selectedCount === 0 && contractCount === 0 && totalUnread === 0)
		return null;

	const palette = isDark ? Colors.dark : Colors.light;
	const rows = [
		{
			key: "selected",
			count: selectedCount,
			icon: CheckCircle,
			accent: "tint",
			label: `candidature${selectedCount > 1 ? "s" : ""} sélectionnée${selectedCount > 1 ? "s" : ""}`,
		},
		{
			key: "contracts",
			count: contractCount,
			icon: FileText,
			accent: "warning",
			label: `contrat${contractCount > 1 ? "s" : ""} à signer`,
		},
		{
			key: "messages",
			count: totalUnread,
			icon: MessageCircle,
			accent: "info",
			label: `message${totalUnread > 1 ? "s" : ""} non lu${totalUnread > 1 ? "s" : ""}`,
		},
	].filter((row) => row.count > 0);

	return (
		<Animated.View entering={FadeIn.duration(220)} style={{ gap: 12 }}>
			<SectionHeader
				title='À faire'
				icon={Briefcase}
				accent='tint'
				onAction={() => router.push("/applications")}
				actionLabel='Candidatures'
			/>

			{/* Lignes de comptage : la carte entière ouvre les candidatures */}
			<PressableScale
				onPress={() => router.push("/applications")}
				accessibilityRole='button'
				accessibilityLabel='Voir mes candidatures'
				style={{
					backgroundColor: palette.cardBackground,
					borderRadius: 12,
					borderWidth: 1,
					borderColor: palette.border,
					paddingHorizontal: 16,
					paddingVertical: 4,
				}}>
				{rows.map((row, index) => {
					const RowIcon = row.icon;
					return (
						<View
							key={row.key}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								paddingVertical: 12,
								borderTopWidth: index === 0 ? 0 : 1,
								borderTopColor: palette.border,
							}}>
							<View
								style={{
									width: 32,
									height: 32,
									borderRadius: 8,
									backgroundColor: palette[`${row.accent}20`],
									alignItems: "center",
									justifyContent: "center",
								}}>
								<RowIcon size={16} color={palette[row.accent]} />
							</View>
							<Text
								style={{
									flex: 1,
									fontSize: 15,
									lineHeight: 21,
									color: palette.text,
								}}>
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_700Bold",
										color: palette[row.accent],
									}}>
									{row.count}
								</Text>{" "}
								{row.label}
							</Text>
							<ChevronRight size={16} color={palette.muted} />
						</View>
					);
				})}
			</PressableScale>
		</Animated.View>
	);
};

export default ApplicationsBlock;
