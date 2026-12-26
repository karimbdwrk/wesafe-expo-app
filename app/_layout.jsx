import React from "react";
import { GluestackUIProvider } from "@/components/ui/gluestack-ui-provider";
import "@/global.css";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import {
	useFonts,
	Inter_400Regular,
	Inter_500Medium,
	Inter_600SemiBold,
	Inter_700Bold,
	Inter_800ExtraBold,
	Inter_900Black,
} from "@expo-google-fonts/inter";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState, useRef } from "react";
import {
	Slot,
	Stack,
	usePathname,
	router,
	DarkTheme,
	DefaultTheme,
	ThemeProvider,
} from "expo-router";
import { AppState, Platform } from "react-native";
import { Fab, FabIcon } from "@/components/ui/fab";
import { MoonIcon, SunIcon } from "@/components/ui/icon";

import MyHeader from "@/components/MyHeader";
import Colors from "@/constants/Colors";
import {
	Zap,
	CircleCheck,
	CircleAlert,
	TriangleAlert,
	Info,
} from "lucide-react-native";
import { ToastIconTile } from "@/components/CustomToast";

import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Toaster } from "sonner-native";
import UpdateBanner from "@/components/UpdateBanner";
import StoreUpdatePrompt from "@/components/StoreUpdatePrompt";
import * as QuickActions from "expo-quick-actions";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "@/context/AuthContext";
import { DataProvider, useDataContext } from "@/context/DataContext";
import { NotificationsProvider } from "@/context/NotificationsContext";
import { ImageProvider } from "@/context/ImageContext";
import {
	ThemeProvider as AppThemeProvider,
	useTheme,
} from "@/context/ThemeContext";
import { getTrainingNotificationRoute } from "@/utils/trainingNotifications";

export { ErrorBoundary } from "expo-router";

// Thèmes de navigation alignés sur la palette de l'app : fond des écrans
// pendant les transitions, barre d'onglets (card) et ses séparateurs
const buildNavigationTheme = (base, palette) => ({
	...base,
	colors: {
		...base.colors,
		primary: palette.tint,
		background: palette.background,
		card: palette.cardBackground,
		text: palette.text,
		border: palette.border,
	},
});
const NAV_THEME_LIGHT = buildNavigationTheme(DefaultTheme, Colors.light);
const NAV_THEME_DARK = buildNavigationTheme(DarkTheme, Colors.dark);

/** Options du Toaster sonner-native, alignées sur les toasts de l'app (CustomToast). */
const buildToasterOptions = (palette, isDark) => ({
	style: {
		paddingVertical: 12,
		paddingLeft: 12,
		paddingRight: 16,
		borderRadius: 16,
		backgroundColor: palette.cardBackground,
		borderWidth: 1,
		borderColor: palette.border,
		shadowColor: "#000000",
		shadowOffset: { width: 0, height: 8 },
		shadowOpacity: isDark ? 0.4 : 0.12,
		shadowRadius: 24,
		elevation: 8,
	},
	toastContentStyle: { gap: 12, alignItems: "center" },
	titleStyle: {
		fontSize: 15,
		lineHeight: 20,
		fontFamily: "Inter_600SemiBold",
		fontWeight: undefined,
		color: palette.text,
	},
	descriptionStyle: {
		fontSize: 14,
		lineHeight: 19,
		fontFamily: "Inter_400Regular",
		color: palette.muted,
	},
});

const buildToasterIcons = (palette) => ({
	success: <ToastIconTile icon={CircleCheck} color={palette.success} />,
	error: <ToastIconTile icon={CircleAlert} color={palette.danger} />,
	warning: <ToastIconTile icon={TriangleAlert} color={palette.warning} />,
	info: <ToastIconTile icon={Info} color={palette.info} />,
});

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
	// const [loaded, error] = useFonts({
	// 	SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
	// 	...FontAwesome.font,
	// });

	const [fontsLoaded, error] = useFonts({
		Inter_400Regular,
		Inter_500Medium,
		Inter_600SemiBold,
		Inter_700Bold,
		Inter_800ExtraBold,
		Inter_900Black,
	});

	useEffect(() => {
		if (error) throw error;
	}, [error]);

	useEffect(() => {
		if (fontsLoaded) {
			SplashScreen.hideAsync();
		}
	}, [fontsLoaded]);

	// if (!loaded) return null;
	if (!fontsLoaded) return null;

	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<AppThemeProvider>
				<AuthProvider>
					<DataProvider>
						<NotificationsProvider>
							<ImageProvider>
								<RootLayoutNav />
							</ImageProvider>
						</NotificationsProvider>
					</DataProvider>
				</AuthProvider>
			</AppThemeProvider>
		</GestureHandlerRootView>
	);
}

// Stocke la navigation en attente depuis une notification (cold start)
const pendingNotificationNav = { current: null };

// Raccourci « Mon QR code » (appui long sur l'icône), candidats seulement
const QR_QUICK_ACTION_SCREEN = "account?openQr=true";
const QR_QUICK_ACTION = {
	id: "qr_code",
	title: "Mon QR code",
	subtitle: "À présenter à un recruteur",
	icon: Platform.OS === "ios" ? "symbol:qrcode" : "shortcut_qr",
	params: { screen: QR_QUICK_ACTION_SCREEN },
};

function RootLayoutNav() {
	const pathname = usePathname();
	const { user, role, loading: authLoading } = useAuth();
	const { colorMode, toggleColorMode } = useTheme();
	const { trackActivity } = useDataContext();

	// Capture la notification avant que l'auth soit prête (cold start UNIQUEMENT)
	// On compare le timestamp de la notification avec le démarrage de l'app
	// pour éviter de traiter une notif background déjà gérée par le listener
	React.useEffect(() => {
		const appStartTime = Date.now();
		Notifications.getLastNotificationResponseAsync().then((response) => {
			if (!response) return;
			// Si la notification date de plus de 5 secondes avant le démarrage, ignorer
			const notifTime = response.notification.date * 1000 || 0; // expo retourne en secondes
			if (appStartTime - notifTime > 5000) return;
			const data = response.notification.request.content.data;
			console.warn("📱 [COLD START ROOT] data:", JSON.stringify(data));
			if (data?.entity_type || data?.screen) {
				pendingNotificationNav.current = data;
			}
		});
	}, []);

	// Raccourci lancé app fermée : traité comme une notification en attente
	React.useEffect(() => {
		if (QuickActions.initial?.params?.screen) {
			pendingNotificationNav.current = {
				screen: QuickActions.initial.params.screen,
			};
		}
	}, []);

	// Raccourci lancé app en arrière-plan
	React.useEffect(() => {
		const subscription = QuickActions.addListener((action) => {
			if (action?.params?.screen && user && role === "candidat") {
				router.push(`/${action.params.screen}`);
			}
		});
		return () => subscription?.remove();
	}, [user, role]);

	// Raccourci proposé aux candidats connectés uniquement
	React.useEffect(() => {
		if (authLoading) return;
		QuickActions.setItems(
			user && role === "candidat" ? [QR_QUICK_ACTION] : [],
		).catch(() => {});
	}, [authLoading, user, role]);

	// Vide les notifications et le badge quand l'app revient au premier plan
	React.useEffect(() => {
		const subscription = AppState.addEventListener(
			"change",
			(nextState) => {
				if (nextState === "active") {
					Notifications.dismissAllNotificationsAsync();
					Notifications.setBadgeCountAsync(0);
				}
			},
		);
		return () => subscription.remove();
	}, []);

	// Track open_app une seule fois quand l'user est connecté
	const hasTrackedOpen = React.useRef(false);
	useEffect(() => {
		if (user?.id && !hasTrackedOpen.current) {
			hasTrackedOpen.current = true;
			trackActivity("open_app");
		}
		if (!user) hasTrackedOpen.current = false;
	}, [user?.id]);

	useEffect(() => {
		console.log(
			"🔄 _layout useEffect - authLoading:",
			authLoading,
			"user:",
			!!user,
			"role:",
			role,
			"pathname:",
			pathname,
		);

		if (authLoading) return;

		// Ne rien faire si on est sur createprofile ou createcompany - laisser ces écrans gérer leur propre navigation
		if (
			pathname === "/createprofile" ||
			pathname === "/createcompany" ||
			pathname === "/createtrainingcenter"
		) {
			console.log("⏸️ Skipping redirect - on creation screen");
			return;
		}

		if (!user) {
			console.log("❌ pas connecté, pathname:", pathname);
			// Lien d'un email (/go/…) : rouvert après la connexion
			if (pathname?.startsWith("/go/")) {
				pendingNotificationNav.current = { screen: pathname.slice(1) };
			}
			// Pas connecté → rediriger vers connexion
			if (
				pathname !== "/connexion" &&
				pathname !== "/signin" &&
				pathname !== "/signup"
			) {
				console.log("🔀 Redirecting to /connexion from", pathname);
				router.replace("/connexion");
			}
			return;
		}

		// Connecté → vérifier la finalisation
		if (role === "unknown") {
			console.log("⚠️ Role unknown, pathname:", pathname);
			// Permettre finalizeregistration
			if (pathname !== "/finalizeregistration") {
				console.log(
					"🔀 Redirecting to /finalizeregistration from",
					pathname,
				);
				router.replace("/finalizeregistration");
			}
			return;
		}

		// Connecté normal → aller sur tabs uniquement si sur les écrans de connexion/signup
		console.log("✅ User connected with role:", role);
		if (
			pathname === "/" ||
			pathname === "/connexion" ||
			pathname === "/signin" ||
			pathname === "/signup" ||
			pathname === "/finalizeregistration"
		) {
			// Si une notification est en attente, on navigue vers elle après les tabs
			const pending = pendingNotificationNav.current;
			if (pending) {
				pendingNotificationNav.current = null;
				console.log(
					"🔀 Redirecting to /tabs/(tabs) then notification",
					pending,
				);
				router.replace("/tabs/(tabs)");
				setTimeout(() => {
					if (
						pending.entity_type === "application" &&
						pending.entity_id
					) {
						router.push({
							pathname: "/application",
							params: { apply_id: pending.entity_id },
						});
					} else if (
						pending.entity_type === "message" &&
						pending.entity_id
					) {
						router.push({
							pathname: "/application",
							params: {
								apply_id: pending.entity_id,
								openMessaging: "true",
							},
						});
					} else if (
						pending.entity_type === "job" &&
						pending.entity_id
					) {
						router.push({
							pathname: "/job",
							params: { id: pending.entity_id },
						});
					} else if (getTrainingNotificationRoute(pending)) {
						router.push(getTrainingNotificationRoute(pending));
					} else if (pending.screen) {
						router.push(`/${pending.screen}`);
					}
				}, 800);
			} else {
				console.log("🔀 Redirecting to /tabs/(tabs) from", pathname);
				router.replace("/tabs/(tabs)");
			}
		}
	}, [authLoading, user, role, pathname]);

	return (
		<>
			<StatusBar style={colorMode === "dark" ? "light" : "dark"} />
			<SafeAreaProvider>
				<GluestackUIProvider mode={colorMode}>
					<ThemeProvider
						value={colorMode === "dark" ? NAV_THEME_DARK : NAV_THEME_LIGHT}>
						<Stack
							screenOptions={{
								header: (props) => (
									<MyHeader
										title={props.options.headerTitle}
										headerRight={props.options.headerRight}
										showBack={props.back}
										titleBadge={props.options.titleBadge}
										titleIcon={props.options.titleIcon}
										headerStyle={props.options.headerStyle}
									/>
								),
								headerShown: false,
								headerBackTitleStyle: { fontSize: 0 },
								headerBackTitle: "Retour",
								headerRightContainerStyle: {
									backgroundColor: "transparent",
								},
								headerBlurEffect: "regular",
								gestureEnabled: true,
								gestureDirection: "horizontal",
							}}>
							<Stack.Screen
								name='index'
								options={{ headerShown: false }}
							/>
							<Stack.Screen
								name='connexion'
								options={{ headerShown: false }}
							/>
							<Stack.Screen
								name='analytics'
								options={{
									headerShown: true,
									headerTitle: "Statistiques",
								}}
							/>
							<Stack.Screen
								name='postjob'
								options={{
									headerShown: true,
									headerTitle: "Publier une offre",
								}}
							/>
							<Stack.Screen
								name='dashboard'
								options={{
									headerShown: true,
									headerTitle: "Mon Dashboard Pro",
								}}
							/>
							<Stack.Screen
								name='notifications'
								options={{
									headerShown: true,
									headerTitle: "Notifications",
								}}
							/>
							<Stack.Screen
								name='createprofile'
								options={{
									headerShown: true,
									headerTitle: "Créer mon profil",
								}}
							/>
							<Stack.Screen
								name='createcompany'
								options={{
									headerShown: true,
									headerTitle: "Créer mon entreprise",
								}}
							/>
							<Stack.Screen
								name='createtrainingcenter'
								options={{
									headerShown: true,
									headerTitle: "Créer mon centre",
								}}
							/>
							<Stack.Screen
								name='trainingcenter'
								options={{
									headerShown: true,
									headerTitle: "Mon centre",
								}}
							/>
							<Stack.Screen
								name='trainingcenterdocuments'
								options={{
									headerShown: true,
									headerTitle: "Documents légaux",
								}}
							/>
							<Stack.Screen
								name='trainingcenterdocument'
								options={{
									headerShown: true,
									headerTitle: "Document",
								}}
							/>
							<Stack.Screen
								name='trainings'
								options={{
									headerShown: true,
									headerTitle: "Formations",
								}}
							/>
							<Stack.Screen
								name='training'
								options={{
									headerShown: true,
									headerTitle: "Formation",
								}}
							/>
							<Stack.Screen
								name='companyprofile'
								options={{ headerShown: true, headerTitle: "Entreprise" }}
							/>
							<Stack.Screen
								name='centerprofile'
								options={{
									headerShown: true,
									headerTitle: "Centre de formation",
								}}
							/>
							<Stack.Screen
								name='trainingbookings'
								options={{
									headerShown: true,
									headerTitle: "Mes formations",
								}}
							/>
							<Stack.Screen
								name='bookingchat'
								options={{
									headerShown: true,
									headerTitle: "Messages",
								}}
							/>
							<Stack.Screen
								name='centertrainings'
								options={{
									headerShown: true,
									headerTitle: "Mes formations",
								}}
							/>
							<Stack.Screen
								name='centertraining'
								options={{
									headerShown: true,
									headerTitle: "Formation",
								}}
							/>
							<Stack.Screen
								name='trainingform'
								options={{
									headerShown: true,
									headerTitle: "Nouvelle formation",
								}}
							/>
							<Stack.Screen
								name='trainingsession'
								options={{
									headerShown: true,
									headerTitle: "Session",
								}}
							/>
							<Stack.Screen
								name='centersubscription'
								options={{
									headerShown: true,
									headerTitle: "Abonnement",
								}}
							/>
							<Stack.Screen
								name='centerjoboffers'
								options={{
									headerShown: true,
									headerTitle: "Offres de formateur",
								}}
							/>
							<Stack.Screen
								name='centerjoboffer'
								options={{
									headerShown: true,
									headerTitle: "Offre",
								}}
							/>
							<Stack.Screen
								name='trainerjobofferform'
								options={{
									headerShown: true,
									headerTitle: "Nouvelle offre",
								}}
							/>
							<Stack.Screen
								name='trainerjoboffers'
								options={{
									headerShown: true,
									headerTitle: "Offres de formateur",
								}}
							/>
							<Stack.Screen
								name='trainerjoboffer'
								options={{
									headerShown: true,
									headerTitle: "Offre de formateur",
								}}
							/>
							<Stack.Screen
								name='centertrainers'
								options={{
									headerShown: true,
									headerTitle: "Mes formateurs",
								}}
							/>
							<Stack.Screen
								name='trainerspace'
								options={{
									headerShown: true,
									headerTitle: "Espace formateur",
								}}
							/>
							<Stack.Screen
								name='trainercategorypicker'
								options={{
									headerShown: true,
									headerTitle: "Ajouter une spécialité",
								}}
							/>
							<Stack.Screen
								name='trainercategory'
								options={{
									headerShown: true,
									headerTitle: "Spécialité",
								}}
							/>
							<Stack.Screen
								name='trainerdocument'
								options={{
									headerShown: true,
									headerTitle: "Document",
								}}
							/>
							<Stack.Screen
								name='updatecompany'
								options={{
									headerShown: true,
									headerTitle: "Mon entreprise",
								}}
							/>
							<Stack.Screen
								name='stamp'
								options={{
									headerShown: true,
									headerTitle: "Mon tampon",
								}}
							/>
							<Stack.Screen name='scanner' />
							<Stack.Screen
								name='buycredits'
								options={{
									headerShown: true,
									headerTitle: "Acheter des crédits",
								}}
							/>
							<Stack.Screen
								name='offers'
								options={{
									headerShown: true,
									headerTitle: "Mes offres",
								}}
							/>
							<Stack.Screen
								name='suggestions'
								options={{
									headerShown: true,
									headerTitle: "Suggestions d'emplois",
								}}
							/>
							<Stack.Screen
								name='applicationspro'
								options={{
									headerShown: true,
									headerTitle: "Candidatures",
								}}
							/>
							<Stack.Screen
								name='profilelist'
								options={{
									headerShown: true,
									headerTitle: "Mes contacts",
								}}
							/>
							<Stack.Screen
								name='profile'
								options={{ headerShown: true }}
							/>
							<Stack.Screen
								name='kbisdocumentverification'
								options={{
									headerShown: true,
									headerTitle: "Vérification KBIS",
								}}
							/>
							<Stack.Screen
								name='account'
								options={{
									headerShown: true,
									headerTitle: "Mon Compte",
								}}
							/>
							<Stack.Screen
								name='documents'
								options={{
									headerShown: true,
									headerTitle: "Mes documents",
								}}
							/>
							<Stack.Screen
								name='iddocumentverification'
								options={{
									headerShown: true,
									headerTitle: "Pièce d'identité",
								}}
							/>
							<Stack.Screen
								name='socialsecuritydocumentverification'
								options={{
									headerShown: true,
									headerTitle: "Sécurité sociale",
								}}
							/>
							<Stack.Screen
								name='updateprofile'
								options={{
									headerShown: true,
									headerTitle: "Mettre à jour mon profil",
								}}
							/>
							<Stack.Screen
								name='curriculumvitae'
								options={{
									headerShown: true,
									headerTitle: "Mon CV",
								}}
							/>
							<Stack.Screen
								name='addexperience'
								options={{ headerShown: true }}
							/>
							<Stack.Screen
								name='signature'
								options={{
									headerShown: true,
									headerTitle: "Ma signature",
								}}
							/>
							<Stack.Screen
								name='settings'
								options={{
									headerShown: true,
									headerTitle: "Paramètres",
								}}
							/>
							<Stack.Screen
								name='prodocs'
								options={{
									headerShown: true,
									headerTitle: "Documents professionnels",
								}}
							/>
							<Stack.Screen
								name='applications'
								options={{
									headerShown: true,
									headerTitle: "Mes candidatures",
								}}
							/>
							<Stack.Screen
								name='application'
								options={{
									headerShown: true,
									headerTitle: "Candidature",
								}}
							/>
							<Stack.Screen
								name='messaging'
								options={{
									presentation: "modal",
									headerShown: false,
									animation: "slide_from_bottom",
									gestureEnabled: true,
									gestureDirection: "vertical",
								}}
							/>
							<Stack.Screen
								name='wishlist'
								options={{
									headerShown: true,
									headerTitle: "Ma Wishlist",
								}}
							/>
							<Stack.Screen
								name='job'
								options={{ headerShown: true }}
							/>
							<Stack.Screen
								name='faq'
								options={{
									headerShown: true,
									headerTitle: "Centre d'aide",
								}}
							/>
							<Stack.Screen
								name='faqpro'
								options={{
									headerShown: true,
									headerTitle: "Centre d'aide",
								}}
							/>
							<Stack.Screen
								name='faqcenter'
								options={{
									headerShown: true,
									headerTitle: "Centre d'aide",
								}}
							/>
							<Stack.Screen
								name='lastminute'
								options={{
									headerShown: true,
									headerTitle: "Offres Last Minute",
									titleIcon: (
										<Zap
											size={18}
											color={Colors[colorMode].warning}
											fill={Colors[colorMode].warning}
										/>
									),
								}}
							/>
							<Stack.Screen
								name='contactus'
								options={{ headerShown: true }}
							/>
							<Stack.Screen
								name='subscription'
								options={{
									headerShown: true,
									headerTitle: "Mon abonnement",
								}}
							/>
							<Stack.Screen
								name='contract'
								options={{
									headerShown: true,
									headerTitle: "Mon contrat",
								}}
							/>
							<Stack.Screen
								name='contractgeneration'
								options={{
									headerShown: true,
									headerTitle: "Génération de contrat",
								}}
							/>
							<Stack.Screen
								name='languages'
								options={{
									headerShown: true,
									headerTitle: "Langue",
								}}
							/>
							<Stack.Screen name='camera' />
							{/* <Slot /> */}
						</Stack>
						{pathname === "/" && (
							<Fab
								onPress={toggleColorMode}
								className='m-6'
								size='lg'>
								<FabIcon
									as={
										colorMode === "dark"
											? MoonIcon
											: SunIcon
									}
								/>
							</Fab>
						)}
					</ThemeProvider>
					{/* Après la navigation : sur Android, sonner-native affiche les
					    toasts dans l'arbre (pas de FullWindowOverlay comme sur iOS),
					    placé avant le Stack il serait recouvert par les écrans. */}
					<Toaster
						theme={colorMode}
						position='top-center'
						swipeToDismissDirection='up'
						gap={8}
						toastOptions={buildToasterOptions(
							Colors[colorMode],
							colorMode === "dark",
						)}
						icons={buildToasterIcons(Colors[colorMode])}
					/>
					{/* Mise à jour OTA téléchargée : proposer de redémarrer */}
					<UpdateBanner />
					{/* Nouvelle version sur les stores (réglée sur le site) */}
					<StoreUpdatePrompt />
				</GluestackUIProvider>
			</SafeAreaProvider>
		</>
	);
}
