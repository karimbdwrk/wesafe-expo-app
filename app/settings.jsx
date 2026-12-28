import React, { useState, useEffect, useCallback } from "react";
import {
	ScrollView,
	Platform,
	View,
	Pressable,
	Share,
} from "react-native";
import { Switch } from "@/components/ui/switch";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import SignOutSection from "@/components/SignOutSection";
import AppVersionInfo from "@/components/AppVersionInfo";
import { FormSection, FieldNote, PrimaryButton } from "@/components/FormKit";
import {
	GraduationCap,
	Newspaper,
	Bell,
	Globe,
	ChevronRight,
	Mail,
	Trash2,
	CheckCircle,
	CircleHelp,
	Moon,
	Sun,
	SunMoon,
	Eye,
	Share2,
} from "lucide-react-native";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
	AlertDialogBody,
} from "@/components/ui/alert-dialog";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { useDataContext } from "@/context/DataContext";
import {
	DELETE_ACCOUNT,
	TOGGLE_PUSH_NOTIFICATIONS,
	TOGGLE_DARK_MODE,
} from "@/utils/activityEvents";

const ICON_INSET = 16 + 30 + 12;

/** Pastille d'icône, toujours dans la teinte de la marque. */
const IconTile = ({ palette, icon: IconCmp }) => (
	<View
		style={{
			width: 30,
			height: 30,
			borderRadius: 8,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: palette.tint20,
		}}>
		<IconCmp size={17} color={palette.tint} />
	</View>
);

const RowSeparator = ({ palette }) => (
	<View
		style={{
			height: 1,
			marginLeft: ICON_INSET,
			backgroundColor: palette.border,
		}}
	/>
);

/** Ligne de réglage : pastille, titre, valeur et chevron (ou contenu à droite). */
const SettingRow = ({
	palette,
	icon,
	title,
	value,
	onPress,
	trailing,
	last,
}) => {
	const content = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
				paddingVertical: 8,
			}}>
			<IconTile palette={palette} icon={icon} />
			<Text
				numberOfLines={1}
				style={{
					flex: 1,
					fontSize: 16,
					lineHeight: 21,
					color: palette.text,
				}}>
				{title}
			</Text>
			{value ? (
				<Text
					style={{
						fontSize: 16,
						lineHeight: 21,
						color: palette.muted,
					}}>
					{value}
				</Text>
			) : null}
			{trailing ??
				(onPress && <ChevronRight size={18} color={palette.muted} />)}
		</View>
	);
	return (
		<View>
			{onPress ? (
				<Pressable
					onPress={onPress}
					accessibilityRole='button'
					accessibilityLabel={[title, value]
						.filter(Boolean)
						.join(", ")}
					style={({ pressed }) => ({
						backgroundColor: pressed
							? palette.muted20
							: "transparent",
					})}>
					{content}
				</Pressable>
			) : (
				content
			)}
			{!last && <RowSeparator palette={palette} />}
		</View>
	);
};

/** Interrupteur natif aux couleurs du thème (piste violette, pastille blanche). */
const ThemedSwitch = ({ palette, value, onValueChange, label }) => (
	<Switch
		value={value}
		onValueChange={onValueChange}
		accessibilityLabel={label}
		trackColor={{ false: palette.muted50, true: palette.tint }}
		thumbColor='#FFFFFF'
		ios_backgroundColor={palette.muted50}
	/>
);

/** Sélecteur segmenté compact Clair / Sombre. */
const ThemeSegmented = ({ palette, isDark, onChange }) => {
	const options = [
		{ key: "light", label: "Clair", icon: Sun, selected: !isDark },
		{ key: "dark", label: "Sombre", icon: Moon, selected: isDark },
	];
	return (
		<View
			accessibilityRole='radiogroup'
			style={{
				flexDirection: "row",
				padding: 2,
				borderRadius: 9,
				backgroundColor: palette.muted20,
			}}>
			{options.map((opt) => {
				const OptIcon = opt.icon;
				return (
					<Pressable
						key={opt.key}
						onPress={() =>
							!opt.selected && onChange(opt.key === "dark")
						}
						accessibilityRole='radio'
						accessibilityState={{ selected: opt.selected }}
						accessibilityLabel={`Thème ${opt.label.toLowerCase()}`}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
							height: 30,
							paddingHorizontal: 12,
							borderRadius: 7,
							backgroundColor: opt.selected
								? palette.cardBackground
								: "transparent",
							borderWidth: opt.selected ? 1 : 0,
							borderColor: palette.border,
						}}>
						<OptIcon
							size={14}
							color={opt.selected ? palette.text : palette.muted}
						/>
						<Text
							style={{
								fontSize: 14,
								fontFamily: opt.selected
									? "Inter_600SemiBold"
									: "Inter_500Medium",
								color: opt.selected
									? palette.text
									: palette.muted,
							}}>
							{opt.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
};

/** Bouton d'action de compte : neutre ou destructif (suppression). */
const AccountButton = ({
	palette,
	icon: IconCmp,
	label,
	destructive,
	onPress,
}) => {
	const color = destructive ? palette.danger : palette.text;
	return (
		<PressableScale
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={label}
			style={{
				height: 52,
				borderRadius: 12,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: 8,
				paddingHorizontal: 16,
				backgroundColor: destructive
					? palette.danger20
					: palette.cardBackground,
				borderWidth: destructive ? 0 : 1,
				borderColor: palette.border,
			}}>
			<IconCmp size={18} color={color} />
			<Text
				style={{
					fontSize: 16,
					fontFamily: "Inter_600SemiBold",
					color,
				}}>
				{label}
			</Text>
		</PressableScale>
	);
};

const Settings = () => {
	const { user, role, accessToken, signOut } = useAuth();
	const { colorMode, setTheme, isDark } = useTheme();
	const { update, trackActivity } = useDataContext();
	const toast = useToast();

	const showToast = (message) => {
		toast.show({
			placement: "top",
			render: ({ id }) => (
				<CustomToast
					id={id}
					icon={CheckCircle}
					color={isDark ? Colors.dark.success : Colors.light.success}
					title={message}
				/>
			),
		});
	};

	const router = useRouter();

	const [notifications, setNotifications] = useState(true);
	const [emailNotifications, setEmailNotifications] = useState(true);
	const [isPublic, setIsPublic] = useState(false);
	// null = réglage indisponible (colonne absente) : la ligne est masquée
	const [recyclingAlerts, setRecyclingAlerts] = useState(null);
	// null = indisponible (compte de démo, RPC absente) : la section est masquée
	const [newsletter, setNewsletter] = useState(null);
	const isCandidate = role === "candidat";
	// Table qui porte les préférences selon le type de compte
	const prefsTable =
		role === "pro"
			? "companies"
			: role === "center"
				? "training_centers"
				: "profiles";
	const [twoFactor, setTwoFactor] = useState(false);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);

	// Charger les préférences depuis Supabase
	const loadNotifPrefs = useCallback(async () => {
		if (!user?.id || !accessToken) return;
		try {
			const { createSupabaseClient } = await import("@/lib/supabase");
			const supabase = createSupabaseClient(accessToken);
			const { data, error } = await supabase
				.from(prefsTable)
				.select(
					isCandidate
						? "push_notifications, email_notifications, is_public"
						: "push_notifications, email_notifications",
				)
				.eq("id", user.id)
				.single();
			if (error || !data) return;
			setNotifications(data.push_notifications ?? true);
			setEmailNotifications(data.email_notifications ?? true);
			if (isCandidate) {
				setIsPublic(!!data.is_public);
				// Requête séparée : un échec ne doit pas bloquer les autres réglages
				const { data: recycling, error: recyclingError } = await supabase
					.from("profiles")
					.select("recycling_alerts")
					.eq("id", user.id)
					.single();
				setRecyclingAlerts(
					recyclingError ? null : !!recycling?.recycling_alerts,
				);
			}
		} catch (e) {
			console.error("loadNotifPrefs error:", e);
		}
	}, [user?.id, prefsTable, isCandidate, accessToken]);

	useEffect(() => {
		loadNotifPrefs();
	}, [loadNotifPrefs]);

	// Newsletter : inscription de l'adresse du compte (RPC, table réservée aux admins)
	useEffect(() => {
		if (!user?.id || !accessToken) return;
		let cancelled = false;
		(async () => {
			try {
				const { createSupabaseClient } = await import("@/lib/supabase");
				const { data, error } = await createSupabaseClient(
					accessToken,
				).rpc("my_newsletter_subscription");
				if (!cancelled) setNewsletter(error || data === null ? null : !!data);
			} catch (e) {
				if (!cancelled) setNewsletter(null);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [user?.id, accessToken]);

	const handleNewsletterToggle = async (value) => {
		setNewsletter(value);
		try {
			const { createSupabaseClient } = await import("@/lib/supabase");
			const { error } = await createSupabaseClient(accessToken).rpc(
				"set_newsletter_subscription",
				{ p_subscribed: value },
			);
			if (error) throw error;
			showToast(
				value
					? "Vous êtes inscrit à la newsletter"
					: "Vous êtes désinscrit de la newsletter",
			);
		} catch (e) {
			console.error("newsletter toggle error:", e);
			setNewsletter(!value);
		}
	};

	// Sauvegarder via le DataContext
	const saveNotifPref = useCallback(
		(field, value) => {
			if (!user?.id) return;
			update(prefsTable, user.id, { [field]: value });
		},
		[user?.id, prefsTable, update],
	);

	// Profil public sur le site (wesafeapp.fr/profile/<id>)
	const publicProfileUrl = `${
		Constants.expoConfig?.extra?.WEBSITE_URL || "https://wesafeapp.fr"
	}/profile/${user?.id}`;

	const handlePublicToggle = async (value) => {
		setIsPublic(value);
		try {
			await update("profiles", user.id, { is_public: value });
			showToast(
				value
					? "Votre profil est maintenant public"
					: "Votre profil n'est plus public",
			);
		} catch (e) {
			setIsPublic(!value);
		}
	};

	// Alertes de recyclage (sessions des centres Premium, calculées en base)
	const handleRecyclingToggle = async (value) => {
		setRecyclingAlerts(value);
		try {
			await update("profiles", user.id, { recycling_alerts: value });
			showToast(
				value
					? "Vous serez prévenu avant l'expiration de vos cartes"
					: "Alertes de recyclage désactivées",
			);
		} catch (e) {
			setRecyclingAlerts(!value);
		}
	};

	const handleSharePublicProfile = () => {
		Share.share({
			message: publicProfileUrl,
			url: publicProfileUrl,
		}).catch(() => {});
	};

	const handlePushToggle = (value) => {
		setNotifications(value);
		trackActivity(TOGGLE_PUSH_NOTIFICATIONS, { enabled: value });
		saveNotifPref("push_notifications", value);
		showToast(
			value
				? "Notifications push activées"
				: "Notifications push désactivées",
		);
	};

	const handleEmailToggle = (value) => {
		setEmailNotifications(value);
		saveNotifPref("email_notifications", value);
		showToast(
			value
				? "Notifications email activées"
				: "Notifications email désactivées",
		);
	};

	const handleThemeToggle = (value) => {
		trackActivity(TOGGLE_DARK_MODE, { dark: value });
		setTheme(value ? "dark" : "light");
	};

	const handleDeleteAccount = async () => {
		trackActivity(DELETE_ACCOUNT);
		if (!user?.id) return;
		setIsDeleting(true);
		try {
			// Marquer le compte comme supprimé côté BDD
			const now = new Date();
			const deletionDate = new Date(
				now.getTime() + 30 * 24 * 60 * 60 * 1000,
			).toISOString();
			if (role === "pro") {
				await update("companies", user.id, {
					company_status: "deleted",
					updated_at: now.toISOString(),
					deletion_date: deletionDate,
				});
			} else if (role === "center") {
				const { createSupabaseClient } = await import("@/lib/supabase");
				const { error } = await createSupabaseClient(accessToken).rpc(
					"request_training_center_deletion",
				);
				if (error) throw error;
			} else {
				await update("profiles", user.id, {
					profile_status: "deleted",
					updated_at: now.toISOString(),
					deletion_date: deletionDate,
				});
			}

			// L'archivage ET l'email sont gérés côté serveur (bypass RLS)
			const res = await fetch(
				`https://hzvbylhdptwgblpdondm.supabase.co/functions/v1/delete-account-notification`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${accessToken}`,
					},
					body: JSON.stringify({
						email: user.email,
						role,
						userId: user.id,
					}),
				},
			);

			if (!res.ok) {
				const err = await res.text();
				console.error("Edge function error:", err);
				setIsDeleting(false);
				return;
			}

			setShowDeleteDialog(false);
			await signOut();
			router.replace("/connexion");
		} catch (e) {
			console.error("Delete account error:", e);
			setIsDeleting(false);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={{
				paddingHorizontal: 20,
				paddingTop: 16,
				paddingBottom: 48,
				gap: 28,
			}}>
			{/* === Apparence === */}
			<FormSection palette={palette} title='Apparence'>
				<SettingRow
					palette={palette}
					icon={SunMoon}
					title='Thème'
					last
					trailing={
						<ThemeSegmented
							palette={palette}
							isDark={isDark}
							onChange={handleThemeToggle}
						/>
					}
				/>
			</FormSection>

			{/* === Notifications === */}
			<FormSection
				palette={palette}
				title='Notifications'
				footer={
					<FieldNote palette={palette}>
						{role === "pro"
							? "Soyez prévenu des nouvelles candidatures et des messages des candidats."
							: role === "center"
								? "Soyez prévenu des demandes de réservation, de la vérification de vos documents et des réponses de vos formateurs."
								: "Soyez prévenu des réponses des recruteurs, des messages et des nouvelles offres."}
					</FieldNote>
				}>
				<SettingRow
					palette={palette}
					icon={Bell}
					title='Notifications push'
					trailing={
						<ThemedSwitch
							palette={palette}
							value={notifications}
							onValueChange={handlePushToggle}
							label='Notifications push'
						/>
					}
				/>
				<SettingRow
					palette={palette}
					icon={Mail}
					title='Notifications par e-mail'
					last
					trailing={
						<ThemedSwitch
							palette={palette}
							value={emailNotifications}
							onValueChange={handleEmailToggle}
							label='Notifications par e-mail'
						/>
					}
				/>
			</FormSection>

			{/* === Confidentialité (candidat) === */}
			{isCandidate && (
				<FormSection
					palette={palette}
					title='Confidentialité'
					footer={
						<FieldNote palette={palette}>
							{isPublic
								? "Tout le monde peut voir votre profil sur wesafeapp.fr via son lien : métier, ville, âge, documents vérifiés et expériences. Vos téléphone, e-mail et numéros de documents restent masqués."
								: "Seuls les recruteurs et centres de formation avec qui vous êtes en relation voient votre profil."}
						</FieldNote>
					}>
					<SettingRow
						palette={palette}
						icon={Eye}
						title='Profil public sur le site'
						last={!isPublic}
						trailing={
							<ThemedSwitch
								palette={palette}
								value={isPublic}
								onValueChange={handlePublicToggle}
								label='Profil public sur le site'
							/>
						}
					/>
					{isPublic && (
						<SettingRow
							palette={palette}
							icon={Share2}
							title='Partager mon profil'
							onPress={handleSharePublicProfile}
							last
						/>
					)}
				</FormSection>
			)}

			{/* === Formations : alertes de recyclage (candidat) === */}
			{isCandidate && recyclingAlerts !== null && (
				<FormSection
					palette={palette}
					title='Formations'
					footer={
						<FieldNote palette={palette}>
							Quand votre carte CNAPS, votre SSIAP ou votre SST expire
							dans les 2 mois, WeSafe vous signale les sessions de
							recyclage près de chez vous. Les centres de formation ne
							voient jamais qui est concerné.
						</FieldNote>
					}>
					<SettingRow
						palette={palette}
						icon={GraduationCap}
						title='Alertes de recyclage'
						last
						trailing={
							<ThemedSwitch
								palette={palette}
								value={recyclingAlerts}
								onValueChange={handleRecyclingToggle}
								label='Alertes de recyclage'
							/>
						}
					/>
				</FormSection>
			)}

			{/* === Newsletter (tous les comptes, hors démo) === */}
			{newsletter !== null && (
				<FormSection
					palette={palette}
					title='Newsletter'
					footer={
						<FieldNote palette={palette}>
							Les actualités de WeSafe par e-mail. Désinscription
							possible à tout moment, ici ou depuis chaque e-mail.
						</FieldNote>
					}>
					<SettingRow
						palette={palette}
						icon={Newspaper}
						title='Recevoir la newsletter'
						last
						trailing={
							<ThemedSwitch
								palette={palette}
								value={newsletter}
								onValueChange={handleNewsletterToggle}
								label='Recevoir la newsletter'
							/>
						}
					/>
				</FormSection>
			)}

			{/* === Aide et support === */}
			<FormSection palette={palette} title='Aide et support'>
				<SettingRow
					palette={palette}
					icon={CircleHelp}
					title="Centre d'aide"
					onPress={() => {
						router.push(
							role === "pro"
								? "/faqpro"
								: role === "center"
									? "/faqcenter"
									: "/faq",
						);
					}}
				/>
				<SettingRow
					palette={palette}
					icon={Globe}
					title='Langue'
					value='Français'
					onPress={() => {
						router.push("/languages");
					}}
					last
				/>
			</FormSection>

			{/* === Compte : déconnexion et suppression === */}
			<SignOutSection />
			<View style={{ gap: 12 }}>
				<AccountButton
					palette={palette}
					icon={Trash2}
					label='Supprimer mon compte'
					destructive
					onPress={() => setShowDeleteDialog(true)}
				/>
				<View style={{ marginHorizontal: 4 }}>
					<FieldNote palette={palette}>
						Après une demande de suppression, votre compte et vos
						données sont effacés définitivement au bout de 30 jours.
					</FieldNote>
				</View>
			</View>

			<AppVersionInfo />

			{/* Confirmation de suppression du compte */}
			<AlertDialog
				isOpen={showDeleteDialog}
				onClose={() => !isDeleting && setShowDeleteDialog(false)}>
				<AlertDialogBackdrop />
				<AlertDialogContent
					style={{
						backgroundColor: palette.cardBackground,
						borderRadius: 20,
						borderWidth: 0,
						padding: 24,
					}}>
					<AlertDialogBody>
						<View style={{ alignItems: "center" }}>
							<View
								style={{
									width: 56,
									height: 56,
									borderRadius: 28,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.danger20,
								}}>
								<Trash2 size={26} color={palette.danger} />
							</View>
							<Text
								accessibilityRole='header'
								style={{
									marginTop: 14,
									fontSize: 20,
									lineHeight: 26,
									letterSpacing: -0.2,
									fontFamily: "Inter_700Bold",
									color: palette.text,
									textAlign: "center",
								}}>
								Supprimer votre compte ?
							</Text>
							<Text
								style={{
									marginTop: 8,
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								Votre compte sera{" "}
								<Text
									style={{
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									définitivement supprimé dans 30 jours
								</Text>
								. Passé ce délai, toutes vos données seront
								effacées.
							</Text>
							<Text
								style={{
									marginTop: 10,
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
									textAlign: "center",
								}}>
								Vous changez d'avis ? Écrivez à{" "}
								<Text
									style={{
										fontFamily: "Inter_600SemiBold",
										color: palette.tint,
									}}>
									support@wesafe.fr
								</Text>{" "}
								avant la fin du délai. Une confirmation sera
								envoyée à {user?.email}.
							</Text>
						</View>
						<View style={{ gap: 8, marginTop: 24 }}>
							<PrimaryButton
								palette={palette}
								label={
									isDeleting
										? "Suppression…"
										: "Supprimer mon compte"
								}
								loading={isDeleting}
								onPress={handleDeleteAccount}
								style={{ backgroundColor: palette.danger }}
							/>
							<Pressable
								onPress={() => setShowDeleteDialog(false)}
								disabled={isDeleting}
								accessibilityRole='button'
								style={({ pressed }) => ({
									height: 48,
									alignItems: "center",
									justifyContent: "center",
									opacity: isDeleting
										? 0.4
										: pressed
											? 0.5
											: 1,
								})}>
								<Text
									style={{
										fontSize: 17,
										fontFamily: "Inter_500Medium",
										color: palette.text,
									}}>
									Annuler
								</Text>
							</Pressable>
						</View>
					</AlertDialogBody>
				</AlertDialogContent>
			</AlertDialog>
		</ScrollView>
	);
};

export default Settings;
