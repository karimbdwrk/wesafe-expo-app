import React, { useState, useRef, useEffect } from "react";
import {
	View,
	Keyboard,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	ActivityIndicator,
	Alert,
} from "react-native";
import axios from "axios";
import Constants from "expo-constants";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import { AlertCircle, MailCheck } from "lucide-react-native";
import {
	AuthField,
	AuthFooter,
	AuthHeader,
	AuthNotice,
	BackButton,
	TextLink,
	fieldGroup,
} from "@/components/AuthKit";
import { PrimaryButton } from "@/components/FormKit";

import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const SignInScreen = () => {
	const { signIn, loading } = useAuth();
	const router = useRouter();
	const { isDark } = useTheme();
	const scrollViewRef = useRef(null);
	const cardYRef = useRef(0);
	const passwordRef = useRef(null);

	const keyboardSubRef = useRef(null);

	// Lance `scroll` une fois le clavier affiché (la zone visible a alors
	// rétréci) ; tout de suite s'il est déjà ouvert.
	const afterKeyboard = (scroll) => {
		const run = () =>
			setTimeout(scroll, Platform.OS === "android" ? 80 : 0);
		keyboardSubRef.current?.remove();
		keyboardSubRef.current = null;
		if (Keyboard.isVisible()) {
			run();
			return;
		}
		keyboardSubRef.current = Keyboard.addListener("keyboardDidShow", () => {
			keyboardSubRef.current?.remove();
			keyboardSubRef.current = null;
			run();
		});
	};

	useEffect(() => () => keyboardSubRef.current?.remove(), []);

	const scrollToEmail = () =>
		afterKeyboard(() =>
			scrollViewRef.current?.scrollTo({
				y: Math.max(0, cardYRef.current - 40),
				animated: true,
			}),
		);

	// Mot de passe : défiler jusqu'en bas pour garder les champs et le
	// bouton « Se connecter » au-dessus du clavier.
	const scrollToPassword = () =>
		afterKeyboard(() =>
			scrollViewRef.current?.scrollToEnd({ animated: true }),
		);
	const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [deletedAccount, setDeletedAccount] = useState(false);
	const [forgotSent, setForgotSent] = useState(false);
	const [forgotLoading, setForgotLoading] = useState(false);

	const handleForgotPassword = async () => {
		const trimmed = email.trim();
		if (!trimmed) {
			Alert.alert(
				"Champ requis",
				'Saisissez votre adresse email dans le champ ci-dessus, puis appuyez sur "Mot de passe oublié".',
			);
			return;
		}
		setForgotLoading(true);
		try {
			// await axios.post(
			// 	`${SUPABASE_URL}/auth/v1/recover`,
			// 	{
			// 		email: trimmed,
			// 		redirect_to:
			// 			"https://VOTRE-DOMAINE-NEXTJS.com/reset-password",
			// 	},
			// 	{
			// 		headers: {
			// 			apikey: SUPABASE_API_KEY,
			// 			"Content-Type": "application/json",
			// 		},
			// 	},
			// );
			await axios.post(
				`${SUPABASE_URL}/functions/v1/send-password-reset`,
				{ email: trimmed },
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						"Content-Type": "application/json",
					},
				},
			);
			setForgotSent(true);
		} catch (e) {
			Alert.alert(
				"Erreur",
				"Impossible d'envoyer l'email. Vérifiez votre adresse et réessayez.",
			);
		} finally {
			setForgotLoading(false);
		}
	};

	const handleLogin = async () => {
		if (!email || !password) {
			Alert.alert("Erreur", "Merci de remplir tous les champs");
			return;
		}
		setDeletedAccount(false);
		setSubmitting(true);
		try {
			// Pré-authentification pour vérifier le statut du compte
			const { data: authData } = await axios.post(
				`${SUPABASE_URL}/auth/v1/token?grant_type=password`,
				{ email, password },
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						"Content-Type": "application/json",
					},
				},
			);

			const userId = authData.user.id;
			const token = authData.access_token;
			const authHeaders = {
				Authorization: `Bearer ${token}`,
				apikey: SUPABASE_API_KEY,
			};

			// Vérifier le statut dans les deux tables en parallèle
			const [profileRes, companyRes] = await Promise.all([
				axios.get(
					`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=profile_status`,
					{ headers: authHeaders },
				),
				axios.get(
					`${SUPABASE_URL}/rest/v1/companies?id=eq.${userId}&select=company_status`,
					{ headers: authHeaders },
				),
			]);

			const profile = profileRes.data[0];
			const company = companyRes.data[0];

			if (
				profile?.profile_status === "deleted" ||
				company?.company_status === "deleted"
			) {
				// Invalider la session et bloquer la connexion
				await axios
					.post(
						`${SUPABASE_URL}/auth/v1/logout`,
						{},
						{ headers: authHeaders },
					)
					.catch(() => {});
				setDeletedAccount(true);
				return;
			}

			// Compte actif → connexion normale
			await signIn(email, password);
		} catch (error) {
			const msg =
				error?.response?.data?.error_description ||
				error?.response?.data?.msg ||
				error.message;
			Alert.alert("Échec de la connexion", msg);
		} finally {
			setSubmitting(false);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const canSubmit = !!email.trim() && !!password;

	return (
		<SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
			<KeyboardAvoidingView
				style={{ flex: 1 }}
				behavior={Platform.OS === "ios" ? "padding" : "height"}>
				<ScrollView
					ref={scrollViewRef}
					contentContainerStyle={{
						flexGrow: 1,
						paddingHorizontal: 20,
						paddingBottom: 32,
					}}
					keyboardShouldPersistTaps='handled'>
					<BackButton
						palette={palette}
						onPress={() => router.back()}
					/>

					<AuthHeader
						palette={palette}
						isDark={isDark}
						title='Connexion'
						subtitle='Content de vous revoir'
					/>

					{/* Identifiants */}
					<View
						onLayout={(e) => {
							cardYRef.current = e.nativeEvent.layout.y;
						}}
						style={fieldGroup(palette)}>
						<AuthField
							palette={palette}
							label='E-mail'
							placeholder='exemple@wesafeapp.com'
							value={email}
							onChangeText={setEmail}
							onFocus={scrollToEmail}
							autoCapitalize='none'
							autoCorrect={false}
							keyboardType='email-address'
							textContentType='emailAddress'
							autoComplete='email'
							returnKeyType='next'
							onSubmitEditing={() => passwordRef.current?.focus()}
							submitBehavior='submit'
						/>
						<AuthField
							palette={palette}
							label='Mot de passe'
							inputRef={passwordRef}
							placeholder='Votre mot de passe'
							value={password}
							onChangeText={setPassword}
							onFocus={scrollToPassword}
							secure
							revealed={showPassword}
							onToggleReveal={() =>
								setShowPassword(!showPassword)
							}
							autoCapitalize='none'
							textContentType='password'
							autoComplete='current-password'
							returnKeyType='go'
							onSubmitEditing={() => canSubmit && handleLogin()}
							last
						/>
					</View>

					<View style={{ alignItems: "flex-end", marginTop: 12 }}>
						{forgotLoading ? (
							<ActivityIndicator
								size='small'
								color={palette.tint}
							/>
						) : (
							<TextLink
								palette={palette}
								label='Mot de passe oublié ?'
								onPress={handleForgotPassword}
							/>
						)}
					</View>

					<PrimaryButton
						palette={palette}
						label={submitting ? "Connexion…" : "Se connecter"}
						onPress={handleLogin}
						loading={submitting}
						disabled={!canSubmit}
						style={{ marginTop: 24 }}
					/>

					{/* Compte en cours de suppression */}
					{deletedAccount && (
						<View style={{ marginTop: 16 }}>
							<AuthNotice
								palette={palette}
								tone='danger'
								icon={AlertCircle}
								title='Compte en cours de suppression'>
								Ce compte a été marqué pour suppression. Si vous
								pensez qu'il s'agit d'une erreur, contactez-nous
								à{" "}
								<Text
									style={{ fontFamily: "Inter_600SemiBold" }}>
									support@wesafeapp.fr
								</Text>{" "}
								avant la date d'échéance.
							</AuthNotice>
						</View>
					)}

					{/* E-mail de réinitialisation envoyé */}
					{forgotSent && (
						<View style={{ marginTop: 16 }}>
							<AuthNotice
								palette={palette}
								tone='success'
								icon={MailCheck}
								title='E-mail envoyé'>
								Un lien de réinitialisation a été envoyé à{" "}
								{email}. Vérifiez votre boîte de réception (et
								vos spams).
							</AuthNotice>
						</View>
					)}

					<View style={{ flex: 1 }} />
					<AuthFooter
						palette={palette}
						question='Pas encore de compte ?'
						actionLabel="M'inscrire"
						onPress={() => router.replace("/signup")}
					/>
				</ScrollView>
			</KeyboardAvoidingView>
		</SafeAreaView>
	);
};

export default SignInScreen;
