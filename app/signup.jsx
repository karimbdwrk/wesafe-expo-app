import React, { useState, useEffect, useRef } from "react";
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
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import Animated, { FadeIn } from "react-native-reanimated";
import { Mail } from "lucide-react-native";
import { Modal, ModalBackdrop, ModalContent } from "@/components/ui/modal";
import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import {
	AuthField,
	AuthFooter,
	AuthHeader,
	BackButton,
	FieldHint,
	StepIndicator,
	TextLink,
	fieldGroup,
} from "@/components/AuthKit";
import { PrimaryButton } from "@/components/FormKit";

import { useAuth } from "../context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "../lib/supabase";
import OTPForm from "../components/OTPForm";

const SignUpScreen = () => {
	const { signUp, loading } = useAuth();
	const router = useRouter();
	const { isDark } = useTheme();
	const initialRef = useRef(null);
	const password2Ref = useRef(null);
	const scrollRef = useRef(null);
	const keyboardSubRef = useRef(null);

	// Focus sur un mot de passe : faire défiler jusqu'en bas pour garder les
	// deux champs et le bouton « Créer mon compte » au-dessus du clavier.
	// On attend que le clavier soit affiché (la zone visible a alors rétréci).
	const scrollToPasswords = () => {
		const scroll = () =>
			setTimeout(
				() => scrollRef.current?.scrollToEnd({ animated: true }),
				Platform.OS === "android" ? 80 : 0,
			);
		keyboardSubRef.current?.remove();
		if (Keyboard.isVisible()) {
			scroll();
			return;
		}
		keyboardSubRef.current = Keyboard.addListener("keyboardDidShow", () => {
			keyboardSubRef.current?.remove();
			keyboardSubRef.current = null;
			scroll();
		});
	};

	useEffect(() => () => keyboardSubRef.current?.remove(), []);

	const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;

	const [generatedOTP, setGeneratedTP] = useState(null);
	const [otpStatus, setOtpStatus] = useState(null);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [password2, setPassword2] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [showPassword2, setShowPassword2] = useState(false);
	const [isCandidate, setIsCandidate] = useState(null);
	const [isCompany, setIsCompany] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [step, setStep] = useState(1);
	const [emailError, setEmailError] = useState("");
	const [checkingEmail, setCheckingEmail] = useState(false);
	const [showModal, setShowModal] = React.useState(false);
	const [countdown, setCountdown] = useState(0);

	const generateOTP = async () => {
		try {
			const supabase = createSupabaseClient();
			const { data, error } = await supabase.functions.invoke(
				"send-signup-otp",
				{ body: { email, name: email } },
			);
			if (error) {
				Alert.alert(
					"Erreur",
					"Échec de l'envoi du code de vérification",
				);
				return;
			}
			setGeneratedTP("sent");
			setShowModal(true);
			setCountdown(30);
		} catch (error) {
			Alert.alert("Erreur", "Échec de l'envoi du code");
		}
	};

	useEffect(() => {
		console.log("isCandidate or isCompany :", isCandidate, isCompany);
	}, [isCandidate, isCompany]);

	useEffect(() => {
		if (countdown <= 0) return;
		const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
		return () => clearTimeout(timer);
	}, [countdown]);

	const checkEmailExists = async () => {
		if (!email || !email.includes("@")) {
			setEmailError("Veuillez entrer une adresse email valide");
			return;
		}
		setCheckingEmail(true);
		setEmailError("");
		try {
			const response = await axios.post(
				`${SUPABASE_URL}/functions/v1/check-email-exists`,
				{ email },
				{
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${SUPABASE_API_KEY}`,
					},
				},
			);
			if (response.data.exists === true) {
				setEmailError("Cet email est déjà utilisé");
			} else {
				// Email disponible → envoyer OTP pour vérifier l'email
				await generateOTP();
			}
		} catch (error) {
			setEmailError("Erreur lors de la vérification");
		} finally {
			setCheckingEmail(false);
		}
	};

	const handleLogup = async () => {
		if (!email || !password) {
			Alert.alert("Erreur", "Merci de remplir tous les champs");
			return;
		}
		if (password !== password2) {
			Alert.alert("Erreur", "Les mots de passe ne correspondent pas");
			return;
		}
		setSubmitting(true);
		try {
			await signUp(email, password, isCandidate, isCompany);
		} catch (error) {
			Alert.alert("Échec de l'inscription", error.message);
		} finally {
			setSubmitting(false);
		}
	};

	const handleOTP = async (newOTP) => {
		if (newOTP.length !== 6) {
			Alert.alert("Erreur", "Le code doit contenir 6 chiffres");
			return;
		}
		setOtpStatus(null);
		try {
			const supabase = createSupabaseClient();
			const { data, error } = await supabase.functions.invoke(
				"verify-signup-otp",
				{ body: { email, otp: newOTP } },
			);
			if (error || !data?.success) {
				const errorMessage = data?.error || "Code invalide ou expiré";
				setOtpStatus("error");
				if (data?.attemptsLeft !== undefined) {
					Alert.alert(
						"Code invalide",
						`${errorMessage}. Il vous reste ${data.attemptsLeft} tentative(s).`,
					);
				} else {
					Alert.alert("Erreur", errorMessage);
				}
				return;
			}
			setOtpStatus("success");
			setTimeout(() => {
				setShowModal(false);
				setStep(2);
				setOtpStatus(null);
			}, 700);
		} catch (error) {
			setOtpStatus("error");
			Alert.alert("Erreur", "Échec de la vérification du code");
		}
	};

	const handleReset = () => {
		setGeneratedTP(null);
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const passwordsMismatch = !!password2 && password !== password2;
	const canSubmitStep2 = !!password && !!password2 && !passwordsMismatch;

	const closeOtp = () => {
		setShowModal(false);
		handleReset();
	};

	return (
		<SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
			<KeyboardAvoidingView
				style={{ flex: 1 }}
				behavior={Platform.OS === "ios" ? "padding" : "height"}>
				<ScrollView
					ref={scrollRef}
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
						title='Créer un compte'
						subtitle={
							step === 1
								? "Commençons par votre adresse e-mail"
								: "Choisissez votre mot de passe"
						}
					/>

					<StepIndicator
						palette={palette}
						step={step}
						total={2}
						label={step === 1 ? "E-mail" : "Mot de passe"}
					/>

					{/* ÉTAPE 1 — E-mail */}
					{step === 1 && (
						<Animated.View
							key='step1'
							entering={FadeIn.duration(200)}>
							<View style={fieldGroup(palette, !!emailError)}>
								<AuthField
									palette={palette}
									label='E-mail'
									placeholder='exemple@wesafeapp.com'
									value={email}
									onChangeText={(text) => {
										setEmail(text);
										setEmailError("");
									}}
									autoCapitalize='none'
									autoCorrect={false}
									keyboardType='email-address'
									textContentType='emailAddress'
									autoComplete='email'
									returnKeyType='next'
									onSubmitEditing={() =>
										email.trim() &&
										!checkingEmail &&
										checkEmailExists()
									}
									last
								/>
							</View>
							{emailError ? (
								<FieldHint palette={palette} tone='danger'>
									{emailError}
								</FieldHint>
							) : (
								<FieldHint palette={palette}>
									Nous vous enverrons un code de vérification,
									valable 5 minutes.
								</FieldHint>
							)}
							<PrimaryButton
								palette={palette}
								label={
									checkingEmail
										? "Vérification…"
										: "Continuer"
								}
								onPress={checkEmailExists}
								loading={checkingEmail}
								disabled={!email.trim()}
								style={{ marginTop: 24 }}
							/>
						</Animated.View>
					)}

					{/* ÉTAPE 2 — Mot de passe */}
					{step === 2 && (
						<Animated.View
							key='step2'
							entering={FadeIn.duration(200)}>
							<View style={fieldGroup(palette)}>
								<AuthField
									palette={palette}
									label='E-mail vérifié'
									value={email}
									editable={false}
									last
								/>
							</View>
							<TextLink
								palette={palette}
								label="Modifier l'e-mail"
								onPress={() => {
									setStep(1);
									setPassword("");
									setPassword2("");
									setIsCandidate(null);
									setIsCompany(null);
								}}
								style={{
									alignSelf: "flex-start",
									marginTop: 8,
									marginLeft: 16,
								}}
							/>

							<View
								style={[
									fieldGroup(palette, passwordsMismatch),
									{ marginTop: 24 },
								]}>
								<AuthField
									palette={palette}
									label='Mot de passe'
									placeholder='Choisissez un mot de passe'
									value={password}
									onChangeText={setPassword}
									secure
									revealed={showPassword}
									onToggleReveal={() =>
										setShowPassword(!showPassword)
									}
									autoCapitalize='none'
									textContentType='newPassword'
									autoComplete='new-password'
									returnKeyType='next'
									onSubmitEditing={() =>
										password2Ref.current?.focus()
									}
									onFocus={scrollToPasswords}
									submitBehavior='submit'
								/>
								<AuthField
									palette={palette}
									label='Confirmer le mot de passe'
									inputRef={password2Ref}
									placeholder='Saisissez-le à nouveau'
									value={password2}
									onChangeText={setPassword2}
									secure
									revealed={showPassword2}
									onToggleReveal={() =>
										setShowPassword2(!showPassword2)
									}
									autoCapitalize='none'
									textContentType='newPassword'
									autoComplete='new-password'
									returnKeyType='go'
									onSubmitEditing={() =>
										canSubmitStep2 && handleLogup()
									}
									onFocus={scrollToPasswords}
									last
								/>
							</View>
							{passwordsMismatch && (
								<FieldHint palette={palette} tone='danger'>
									Les mots de passe ne correspondent pas.
								</FieldHint>
							)}

							<PrimaryButton
								palette={palette}
								label={
									submitting
										? "Création du compte…"
										: "Créer mon compte"
								}
								onPress={handleLogup}
								loading={submitting}
								disabled={!canSubmitStep2}
								style={{ marginTop: 24 }}
							/>
						</Animated.View>
					)}

					<View style={{ flex: 1 }} />
					<AuthFooter
						palette={palette}
						question='Déjà un compte ?'
						actionLabel='Me connecter'
						onPress={() => router.replace("/signin")}
					/>
				</ScrollView>
			</KeyboardAvoidingView>

			{/* Vérification de l'e-mail par code */}
			<Modal
				isOpen={showModal}
				initialFocusRef={initialRef}
				onClose={closeOtp}
				size='lg'>
				<ModalBackdrop />
				<ModalContent
					style={{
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
								backgroundColor: palette.tint20,
								alignItems: "center",
								justifyContent: "center",
								marginBottom: 8,
							}}>
							<Mail size={26} color={palette.tint} />
						</View>
						<Text
							accessibilityRole='header'
							style={{
								fontSize: 20,
								lineHeight: 24,
								letterSpacing: -0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
								textAlign: "center",
							}}>
							Vérifiez votre e-mail
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							Saisissez le code à 6 chiffres envoyé à{" "}
							<Text
								style={{
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{email}
							</Text>
						</Text>
					</View>

					<OTPForm
						onSubmit={handleOTP}
						status={otpStatus}
						onReset={() => setOtpStatus(null)}
					/>

					<View style={{ alignItems: "center", gap: 6 }}>
						{countdown > 0 ? (
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
								}}>
								Renvoyer un code dans {countdown} s
							</Text>
						) : (
							<TextLink
								palette={palette}
								label='Renvoyer un code'
								onPress={generateOTP}
							/>
						)}
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								color: palette.muted,
								textAlign: "center",
							}}>
							Pas reçu ? Pensez à vérifier vos spams.
						</Text>
					</View>

					<PressableScale
						onPress={closeOtp}
						accessibilityRole='button'
						style={{
							marginTop: 20,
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
				</ModalContent>
			</Modal>
		</SafeAreaView>
	);
};
export default SignUpScreen;
