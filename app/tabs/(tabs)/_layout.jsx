import React, { useCallback, useState, useEffect, useRef } from "react";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import {
	Link,
	Tabs,
	useRouter,
	Slot,
	useSegments,
	useFocusEffect,
} from "expo-router";
import { useClientOnlyValue } from "@/components/useClientOnlyValue";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import {
	View,
	StyleSheet,
	Pressable,
	Image,
	Platform,
	Text as RNText,
	AppState,
} from "react-native";
import Svg, { Path, G, Defs, LinearGradient, Stop } from "react-native-svg";
import {
	Avatar,
	AvatarBadge,
	AvatarFallbackText,
	AvatarImage,
} from "@/components/ui/avatar";
import { Button, ButtonText, ButtonIcon } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";
import { Badge, BadgeText } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import {
	Menu,
	MenuItem,
	MenuItemLabel,
	MenuSeparator,
} from "@/components/ui/menu";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import AppTabBar from "@/components/AppTabBar";

import {
	AlertTriangle,
	Bookmark,
	ShieldUser,
	FileText,
	Power,
	Home,
	LayoutDashboard,
	Plus,
	IdCard,
	BookUser,
	Layers,
	FolderKanban,
	Timer,
	Trophy,
	Box,
	House,
	Bell,
	Info,
	Settings,
	BookmarkCheck,
	GraduationCap,
	Zap,
} from "lucide-react-native";

import Colors from "@/constants/Colors";
import { useColorScheme } from "@/components/useColorScheme";

import { supabase, createSupabaseClient } from "@/lib/supabase";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useNotifications } from "@/context/NotificationsContext";

import LoggedInAppInitializer from "@/context/LoggedInAppInitializer";
import MyHeader, {
	HeaderIconButton,
	HeaderAvatar,
} from "@/components/MyHeader";
import LogoTitle from "@/assets/icons/Logo";
import { useTheme } from "@/context/ThemeContext";
import { toast } from "sonner-native";
import { width } from "dom-helpers";

import {
	setupNotificationResponseListener,
	navigateFromNotificationData,
} from "@/utils/pushNotifications";

// Notifications.setNotificationHandler({
// 	handleNotification: async () => ({
// 		shouldShowAlert: true,
// 		shouldPlaySound: false,
// 		shouldSetBadge: false,
// 	}),
// });

const TOKEN_API_ENDPOINT =
	"https://hzvbylhdptwgblpdondm.supabase.co/functions/v1/store-push-token";

export default function TabLayout({ theme = "light" }) {
	const colorScheme = useColorScheme();
	const { isDark } = useTheme();
	const {
		accessToken,
		role,
		signOut,
		user,
		userProfile,
		userCompany,
		userTrainingCenter,
		loadUserData,
		loadSession,
		checkSubscription,
		hasSubscription,
		loading: authLoading,
	} = useAuth();
	const { getAll } = useDataContext();
	const router = useRouter();
	const toast = useToast();
	const segments = useSegments();
	const [menuOpen, setMenuOpen] = useState(false);

	// const [unreadCount, setUnreadCount] = useState(0);
	const {
		notifications,
		unreadCount: contextUnreadCount,
		fetchNotifications,
		refreshUnreadCount,
	} = useNotifications();

	useFocusEffect(
		useCallback(() => {
			refreshUnreadCount();
		}, [refreshUnreadCount]),
	);

	// Rafraîchit le badge quand l'app revient au premier plan (depuis background/cold start)
	useEffect(() => {
		const subscription = AppState.addEventListener(
			"change",
			(nextState) => {
				if (nextState === "active") {
					refreshUnreadCount();
				}
			},
		);
		return () => subscription.remove();
	}, [refreshUnreadCount]);

	// Fermer le menu quand la route change
	useEffect(() => {
		setMenuOpen(false);
	}, [segments]);

	useEffect(() => {
		// Fermer le menu quand la route change
		setMenuOpen(false);
	}, [segments]);

	useEffect(() => {
		if (user && !authLoading && role === "unknown") {
			// Vérifier si l'utilisateur est dans les tabs avant de rediriger
			const inTabsGroup = segments[0] === "tabs";
			if (inTabsGroup) {
				router.replace("/finalizeregistration");
			}
		}
	}, [user, role, authLoading]);

	// Listener background (app en arrière-plan)
	useEffect(() => {
		const unsubscribe = setupNotificationResponseListener(router);
		return unsubscribe;
	}, [router]);

	// async function registerForPushNotificationsAsync(companyId) {
	// 	let token;
	// 	if (Device.isDevice) {
	// 		const { status: existingStatus } =
	// 			await Notifications.getPermissionsAsync();
	// 		let finalStatus = existingStatus;
	// 		if (existingStatus !== "granted") {
	// 			const { status } =
	// 				await Notifications.requestPermissionsAsync();
	// 			finalStatus = status;
	// 		}
	// 		if (finalStatus !== "granted") {
	// 			console.warn("Failed to get push token for push notification!");
	// 			return;
	// 		}
	// 		token = (await Notifications.getExpoPushTokenAsync()).data;
	// 	} else {
	// 		console.warn("Must use physical device for Push Notifications");
	// 	}

	// 	if (Platform.OS === "android") {
	// 		Notifications.setNotificationChannelAsync("default", {
	// 			name: "default",
	// 			importance: Notifications.AndroidImportance.MAX,
	// 			vibrationPattern: [0, 250, 250, 250],
	// 			lightColor: "#FF231F7C",
	// 		});
	// 	}
	// 	return token;
	// }

	useEffect(() => {
		// Appeler registerForPushNotificationsAsync() au démarrage de l'app ou après connexion
		// ...
		const subscription =
			Notifications.addNotificationResponseReceivedListener(
				(response) => {
					const { screen, offerId } =
						response.notification.request.content.data;
					if (screen === "OfferDetails" && offerId) {
						// Naviguer vers l'écran de l'offre
						navigation.navigate("OfferDetails", {
							offerId: offerId,
						});
					}
				},
			);
		return () => subscription.remove();
	}, []);

	// useEffect(() => {
	// 	userCompany && registerForPushNotificationsAsync(userCompany.id);
	// }, [userCompany]);

	// Bouton « + » (pro) : publication si l'entreprise est active, sinon avertissement
	const handlePublishPress = () => {
		if (userCompany?.company_status === "active") {
			router.push("/postjob");
			return;
		}
		toast.show({
			placement: "top",
			render: ({ id }) => (
				<CustomToast
					id={id}
					icon={AlertTriangle}
					color={isDark ? Colors.dark.warning : Colors.light.warning}
					title='Entreprise pas encore validée'
					description='Votre entreprise est en cours de validation.'
				/>
			),
		});
	};

	return (
		<>
			{user && <LoggedInAppInitializer />}
			<Tabs
				tabBar={(props) => (
					<AppTabBar
						{...props}
						// « Last Minute » et « Formations » : candidats seulement.
						// Centre de formation : pas d'onglet « Offres » non plus.
						hiddenRoutes={
							role === "candidat"
								? []
								: role === "center"
									? ["tab2", "tab3", "tab4"]
									: ["tab3", "tab4"]
						}
						centerAction={
							role === "pro" && userCompany
								? {
										enabled: userCompany.company_status === "active",
										label: "Publier une offre",
										onPress: handlePublishPress,
									}
								: null
						}
					/>
				)}
				screenOptions={{
					headerShown: true,
					header: ({ options }) => (
						<MyHeader
							logo={
								<LogoTitle
									colorScheme={isDark ? "dark" : "light"}
								/>
							}
							headerRight={() => (
								<>
									{!accessToken && (
										<HeaderIconButton
											icon={Info}
											label='Se connecter'
											onPress={() => router.push("/signin")}
										/>
									)}
									<HeaderIconButton
										icon={Bell}
										label='Notifications'
										badge={contextUnreadCount}
										onPress={() => router.push("/notifications")}
									/>
									{role === "candidat" && (
										<HeaderAvatar
											name={[
												userProfile?.firstname,
												userProfile?.lastname,
											]
												.filter(Boolean)
												.join(" ")}
											uri={userProfile?.avatar_url}
											label='Mon compte'
											onPress={() => router.push("/account")}
											indicator={
												!userProfile
													? null
													: userProfile.profile_status ===
														  "pending"
														? {
																type: "alert",
																accent: "warning",
																label: "Profil à compléter",
															}
														: userProfile.profile_status ===
																	"rejected" ||
															  userProfile.profile_status ===
																	"suspended"
															? {
																	type: "alert",
																	accent: "danger",
																	label:
																		userProfile.profile_status ===
																		"rejected"
																			? "Profil refusé"
																			: "Profil suspendu",
																}
															: userProfile.profile_status ===
																  "verified"
																? {
																		type: "dot",
																		accent: userProfile.is_available
																			? "success"
																			: "muted",
																		label: userProfile.is_available
																			? "Disponible"
																			: "Indisponible",
																	}
																: null
											}
										/>
									)}
									{role === "center" && (
										<HeaderAvatar
											name={userTrainingCenter?.name}
											uri={userTrainingCenter?.logo_url}
											label='Mon centre'
											onPress={() => router.push("/trainingcenter")}
											indicator={
												userTrainingCenter?.status === "pending"
													? {
															type: "alert",
															accent: "warning",
															label: "Centre en attente de validation",
														}
													: userTrainingCenter?.status === "rejected" ||
														  userTrainingCenter?.status === "suspended"
														? {
																type: "alert",
																accent: "danger",
																label:
																	userTrainingCenter.status === "rejected"
																		? "Centre refusé"
																		: "Centre suspendu",
															}
														: null
											}
										/>
									)}
									{role === "pro" && (
										<HeaderAvatar
											name={userCompany?.name}
											uri={userCompany?.logo_url}
											label='Mon dashboard'
											onPress={() => router.push("/dashboard")}
											indicator={
												!userCompany
													? null
													: userCompany.company_status ===
														  "pending"
														? {
																type: "alert",
																accent: "warning",
																label: "Entreprise en attente de validation",
															}
														: userCompany.company_status ===
																	"rejected" ||
															  userCompany.company_status ===
																	"suspended"
															? {
																	type: "alert",
																	accent: "danger",
																	label:
																		userCompany.company_status ===
																		"rejected"
																			? "Entreprise refusée"
																			: "Entreprise suspendue",
																}
															: userCompany.company_status ===
																		"verified" ||
																  userCompany.company_status ===
																		"active"
																? {
																		type: "dot",
																		accent:
																			userCompany.subscription_status ===
																			"premium"
																				? "success"
																				: userCompany.subscription_status ===
																					  "standard_plus"
																					? "info"
																					: "muted",
																		label:
																			userCompany.subscription_status ===
																			"premium"
																				? "Premium"
																				: userCompany.subscription_status ===
																					  "standard_plus"
																					? "Standard+"
																					: "Standard",
																	}
																: null
											}
										/>
									)}
								</>
							)}
						/>
					),
				}}>
				<Tabs.Screen
					name='tab1'
					options={{
						title: "Accueil",
						tabBarIcon: ({ color }) => (
							<House color={color} size={24} strokeWidth={2} />
						),
					}}
				/>
				<Tabs.Screen
					name='tab2'
					options={{
						title: "Offres",
						tabBarIcon: ({ color }) => (
							<Layers color={color} size={24} strokeWidth={2} />
						),
					}}
				/>
				<Tabs.Screen
					name='tab3'
					options={{
						title: "Last Minute",
						// Orange Last Minute quand l'onglet est sélectionné
						tabBarActiveTintColor: isDark
							? Colors.dark.warning
							: Colors.light.warning,
						tabBarIcon: ({ color }) => (
							<Zap color={color} size={24} strokeWidth={2} />
						),
					}}
				/>
				<Tabs.Screen
					name='tab4'
					options={{
						title: "Formations",
						tabBarIcon: ({ color }) => (
							<GraduationCap color={color} size={24} strokeWidth={2} />
						),
					}}
				/>
			</Tabs>
		</>
	);
}
