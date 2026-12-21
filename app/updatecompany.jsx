import React, { useState, useEffect, useRef } from "react";
import {
	View,
	ScrollView,
	Platform,
	KeyboardAvoidingView,
	Pressable,
	TextInput,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import {
	CheckCircle,
	CircleCheck,
	AlertCircle,
	Lock,
	MapPin,
	Search,
	X,
} from "lucide-react-native";

import { useDataContext } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import CustomToast from "@/components/CustomToast";
import {
	FormSection,
	FormRow,
	RowInput,
	FieldNote,
	Hairline,
	PrimaryButton,
	groupCard,
} from "@/components/FormKit";
import { Skeleton } from "@/components/HomeSection";

/** Suggestion d'adresse affichée dans la carte, sous le champ de recherche. */
const AddressSuggestion = ({ palette, item, onPress }) => (
	<Pressable
		onPress={onPress}
		accessibilityRole='button'
		accessibilityLabel={`Choisir ${item.label}`}
		style={({ pressed }) => ({
			backgroundColor: pressed ? palette.muted20 : "transparent",
		})}>
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				minHeight: 52,
				paddingHorizontal: 16,
				paddingVertical: 10,
			}}>
			<MapPin size={18} color={palette.muted} />
			<View style={{ flex: 1 }}>
				<Text
					numberOfLines={1}
					style={{
						fontSize: 16,
						lineHeight: 21,
						color: palette.text,
					}}>
					{item.street || item.label}
				</Text>
				<Text
					numberOfLines={1}
					style={{
						fontSize: 13,
						lineHeight: 18,
						color: palette.muted,
					}}>
					{[item.postcode, item.city].filter(Boolean).join(" ")}
				</Text>
			</View>
		</View>
	</Pressable>
);

/** Squelette pendant le chargement des données de l'entreprise. */
const UpdateCompanySkeleton = ({ palette }) => (
	<View
		style={{
			flex: 1,
			backgroundColor: palette.background,
			padding: 20,
			gap: 28,
		}}>
		{[2, 2, 2, 1].map((count, g) => (
			<View key={g} style={{ gap: 8 }}>
				<Skeleton width={110} height={12} />
				<View style={{ ...groupCard(palette), padding: 16, gap: 22 }}>
					{Array.from({ length: count }).map((_, i) => (
						<View key={i} style={{ flexDirection: "row", gap: 16 }}>
							<Skeleton width={90} height={16} />
							<Skeleton width='45%' height={16} />
						</View>
					))}
				</View>
			</View>
		))}
	</View>
);

const UpdateCompany = () => {
	const router = useRouter();
	const { user } = useAuth();
	const { update, getById, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const toast = useToast();

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const footerHeight = 52 + 12 + Math.max(insets.bottom, 16);

	const [name, setName] = useState("");
	// const [siret, setSiret] = useState("");
	const [email, setEmail] = useState("");
	const [description, setDescription] = useState("");
	const [legalFirstname, setLegalFirstname] = useState("");
	const [legalLastname, setLegalLastname] = useState("");
	const [street, setStreet] = useState("");
	const [postcode, setPostcode] = useState("");
	const [city, setCity] = useState("");
	const [complement, setComplement] = useState("");
	const [addressQuery, setAddressQuery] = useState("");
	const [addressResults, setAddressResults] = useState([]);
	const [selectedAddress, setSelectedAddress] = useState(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isLoading, setIsLoading] = useState(true);

	const scrollViewRef = useRef(null);
	const nameInputRef = useRef(null);
	const siretInputRef = useRef(null);
	const emailInputRef = useRef(null);
	const descriptionInputRef = useRef(null);
	const legalFirstnameInputRef = useRef(null);
	const legalLastnameInputRef = useRef(null);
	const addressInputRef = useRef(null);
	const complementInputRef = useRef(null);

	// Formater le SIRET avec des espaces : 123 456 789 00013
	const formatSiret = (value) => {
		const cleaned = value.replace(/\s/g, "");
		const match = cleaned.match(/^(\d{0,3})(\d{0,3})(\d{0,3})(\d{0,5})$/);
		if (match) {
			return [match[1], match[2], match[3], match[4]]
				.filter(Boolean)
				.join(" ");
		}
		return value;
	};

	// Gérer le changement de SIRET
	const handleSiretChange = (value) => {
		const cleaned = value.replace(/\s/g, "");
		if (cleaned.length <= 14 && /^\d*$/.test(cleaned)) {
			setSiret(cleaned);
		}
	};

	// Fonction pour scroller vers l'input en focus
	const scrollToInput = (inputRef) => {
		if (inputRef.current && scrollViewRef.current) {
			setTimeout(() => {
				inputRef.current.measureLayout(
					scrollViewRef.current,
					(x, y) => {
						scrollViewRef.current.scrollTo({
							y: y - 100,
							animated: true,
						});
					},
					() => {},
				);
			}, 100);
		}
	};

	const searchAddress = async (query) => {
		if (!query || query.length < 3) {
			setAddressResults([]);
			return;
		}
		try {
			const res = await fetch(
				`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=5`,
			);
			const data = await res.json();
			const results = (data.features || []).map((item) => ({
				label: item.properties.label,
				city: item.properties.city,
				postcode: item.properties.postcode,
				street: item.properties.name,
			}));
			console.log("Address search results:", results);
			setAddressResults(results);
		} catch (e) {
			console.error("searchAddress error:", e);
		}
	};

	const handleUpdateCompany = async () => {
		if (!name || !email) {
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Champs obligatoires'
						description="Veuillez remplir le nom, le SIRET et l'email de l'entreprise."
					/>
				),
			});
			return;
		}

		setIsSubmitting(true);
		try {
			const updateCompany = await update("companies", user.id, {
				name: name,
				// siret: siret,
				email: email,
				street: street,
				address_complement: complement.trim() || null,
				postcode: postcode,
				city: city,
				description: description,
				legal_representative_firstname: legalFirstname,
				legal_representative_lastname: legalLastname,
			});
			console.log("update company :", updateCompany);

			toast.show({
				placement: "top",
				duration: 5000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={
							isDark ? Colors.dark.success : Colors.light.success
						}
						title='Entreprise mise à jour !'
						description='Les informations ont été enregistrées avec succès.'
					/>
				),
			});
			trackActivity("update_profile");
			setTimeout(() => {
				try {
					router.back();
				} catch {
					router.replace("/account");
				}
			}, 1500);
		} catch (error) {
			console.log("error update company", error);
			toast.show({
				placement: "top",
				duration: 4000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={
							isDark ? Colors.dark.danger : Colors.light.danger
						}
						title='Erreur'
						description="Impossible de mettre à jour l'entreprise."
					/>
				),
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	useEffect(() => {
		const loadCompanyData = async () => {
			try {
				if (user?.id) {
					const companyData = await getById(
						"companies",
						user.id,
						"name,siret,email,street,address_complement,postcode,city,description,legal_representative_firstname,legal_representative_lastname",
					);

					if (companyData) {
						setName(companyData.name || "");
						// setSiret(companyData.siret || "");
						setEmail(companyData.email || "");
						const savedAddress = companyData.street || "";
						const savedPostcode = companyData.postcode || "";
						const savedCity = companyData.city || "";
						setStreet(savedAddress);
						setPostcode(savedPostcode);
						setCity(savedCity);
						setComplement(companyData.address_complement || "");
						setAddressQuery("");
						if (savedAddress) {
							setSelectedAddress({
								label: savedAddress,
								street: savedAddress,
								postcode: savedPostcode,
								city: savedCity,
							});
						}
						setDescription(companyData.description || "");
						setLegalFirstname(
							companyData.legal_representative_firstname || "",
						);
						setLegalLastname(
							companyData.legal_representative_lastname || "",
						);
					}
				}
			} catch (error) {
				console.error("Error loading company data:", error);
				toast.show({
					placement: "top",
					duration: 4000,
					render: ({ id }) => (
						<CustomToast
							id={id}
							icon={AlertCircle}
							color={
								isDark
									? Colors.dark.danger
									: Colors.light.danger
							}
							title='Erreur'
							description="Impossible de charger les données de l'entreprise."
						/>
					),
				});
			} finally {
				setIsLoading(false);
			}
		};

		loadCompanyData();
	}, [user?.id]);

	// Saisie de recherche d'adresse (même comportement qu'avant : vider le champ efface l'adresse)
	const handleAddressChange = (text) => {
		setAddressQuery(text);
		if (!text) {
			setStreet("");
			setPostcode("");
			setCity("");
			setSelectedAddress(null);
		}
		searchAddress(text);
	};

	const handleSelectAddress = (item) => {
		setStreet(item.street || "");
		setPostcode(item.postcode || "");
		setCity(item.city || "");
		setAddressQuery("");
		setSelectedAddress(item);
		setAddressResults([]);
	};

	if (isLoading) {
		return <UpdateCompanySkeleton palette={palette} />;
	}

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<KeyboardAvoidingView
				behavior={Platform.OS === "ios" ? "padding" : undefined}
				style={{ flex: 1 }}
				keyboardVerticalOffset={100}>
				<ScrollView
					ref={scrollViewRef}
					style={{ flex: 1 }}
					keyboardShouldPersistTaps='handled'
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 16,
						paddingBottom: footerHeight + 24,
					}}>
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{ gap: 28 }}>
						{/* === Entreprise === */}
						<FormSection
							palette={palette}
							title='Entreprise'
							footer={
								<FieldNote palette={palette} icon={Lock}>
									L'e-mail de l'entreprise ne peut pas être
									modifié.
								</FieldNote>
							}>
							<FormRow
								palette={palette}
								label='Nom'
								required
								rowRef={nameInputRef}
								error={!name.trim()}>
								<RowInput
									palette={palette}
									placeholder="Nom de l'entreprise"
									value={name}
									onChangeText={setName}
									onFocus={() => scrollToInput(nameInputRef)}
									autoCapitalize='words'
									textContentType='organizationName'
									returnKeyType='done'
								/>
							</FormRow>
							<FormRow
								palette={palette}
								label='E-mail'
								rowRef={emailInputRef}
								last>
								<Text
									numberOfLines={1}
									accessibilityLabel={`E-mail, ${email || "non renseigné"}, non modifiable`}
									style={{
										flex: 1,
										fontSize: 16,
										lineHeight: 21,
										color: palette.muted,
									}}>
									{email || "Non renseigné"}
								</Text>
								<Lock size={16} color={palette.muted} />
							</FormRow>
						</FormSection>

						{/* === Représentant légal === */}
						<FormSection
							palette={palette}
							title='Représentant légal'
							footer={
								<FieldNote palette={palette}>
									Utilisé dans les contrats générés depuis
									l'app.
								</FieldNote>
							}>
							<FormRow
								palette={palette}
								label='Prénom'
								rowRef={legalFirstnameInputRef}>
								<RowInput
									palette={palette}
									placeholder='Prénom'
									value={legalFirstname}
									onChangeText={setLegalFirstname}
									onFocus={() =>
										scrollToInput(legalFirstnameInputRef)
									}
									autoCapitalize='words'
									textContentType='givenName'
								/>
							</FormRow>
							<FormRow
								palette={palette}
								label='Nom'
								rowRef={legalLastnameInputRef}
								last>
								<RowInput
									palette={palette}
									placeholder='Nom'
									value={legalLastname}
									onChangeText={setLegalLastname}
									onFocus={() =>
										scrollToInput(legalLastnameInputRef)
									}
									autoCapitalize='words'
									textContentType='familyName'
								/>
							</FormRow>
						</FormSection>

						{/* === Adresse === */}
						<FormSection palette={palette} title='Adresse'>
							<View ref={addressInputRef}>
								{selectedAddress && (
									<>
										<View
											accessible
											accessibilityLabel={`Adresse enregistrée : ${selectedAddress.street}, ${[selectedAddress.postcode, selectedAddress.city].filter(Boolean).join(" ")}`}
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 12,
												minHeight: 60,
												paddingHorizontal: 16,
												paddingVertical: 10,
											}}>
											<View
												style={{
													width: 32,
													height: 32,
													borderRadius: 8,
													alignItems: "center",
													justifyContent: "center",
													backgroundColor:
														palette.tint20,
												}}>
												<MapPin
													size={18}
													color={palette.tint}
												/>
											</View>
											<View style={{ flex: 1 }}>
												<Text
													style={{
														fontSize: 16,
														lineHeight: 21,
														color: palette.text,
													}}>
													{selectedAddress.street}
												</Text>
												<Text
													style={{
														fontSize: 13,
														lineHeight: 18,
														color: palette.muted,
													}}>
													{[
														selectedAddress.postcode,
														selectedAddress.city,
													]
														.filter(Boolean)
														.join(" ")}
												</Text>
											</View>
											<CircleCheck
												size={20}
												color={palette.success}
											/>
										</View>
										<Hairline palette={palette} />
									</>
								)}

								{/* Champ de recherche */}
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 10,
										minHeight: 52,
										paddingHorizontal: 16,
									}}>
									<Search size={18} color={palette.muted} />
									<TextInput
										placeholder={
											selectedAddress
												? "Changer d'adresse"
												: "Rechercher une adresse"
										}
										placeholderTextColor={palette.muted}
										value={addressQuery}
										onChangeText={handleAddressChange}
										onFocus={() =>
											scrollToInput(addressInputRef)
										}
										autoCapitalize='none'
										autoCorrect={false}
										returnKeyType='search'
										accessibilityLabel='Rechercher une adresse'
										style={{
											flex: 1,
											paddingVertical: 14,
											fontSize: 16,
											fontFamily: "Inter_400Regular",
											color: palette.text,
										}}
									/>
									{addressQuery.length > 0 && (
										<Pressable
											onPress={() => {
												setAddressQuery("");
												setAddressResults([]);
											}}
											hitSlop={12}
											accessibilityRole='button'
											accessibilityLabel='Effacer la recherche'
											style={({ pressed }) => ({
												width: 20,
												height: 20,
												borderRadius: 10,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor:
													palette.muted50,
												opacity: pressed ? 0.6 : 1,
											})}>
											<X
												size={12}
												color={palette.cardBackground}
												strokeWidth={3}
											/>
										</Pressable>
									)}
								</View>

								{/* Suggestions */}
								{addressResults.map((item, i) => (
									<View key={i}>
										<Hairline
											palette={palette}
											inset={46}
										/>
										<AddressSuggestion
											palette={palette}
											item={item}
											onPress={() =>
												handleSelectAddress(item)
											}
										/>
									</View>
								))}

								{/* Complément : bâtiment, étage, porte… */}
								<Hairline palette={palette} />
								<FormRow
									palette={palette}
									label='Complément'
									rowRef={complementInputRef}
									last>
									<RowInput
										palette={palette}
										placeholder='Bâtiment, étage, porte…'
										value={complement}
										onChangeText={setComplement}
										onFocus={() =>
											scrollToInput(complementInputRef)
										}
										maxLength={120}
										textContentType='streetAddressLine2'
										autoComplete='address-line2'
									/>
								</FormRow>
							</View>
						</FormSection>

						{/* === Description === */}
						<FormSection
							palette={palette}
							title='Description'
							footer={
								<FieldNote palette={palette}>
									Une brève description de votre activité,
									visible par les candidats.
								</FieldNote>
							}>
							<View ref={descriptionInputRef}>
								<TextInput
									multiline
									placeholder='Présentez votre entreprise…'
									placeholderTextColor={palette.muted}
									value={description}
									onChangeText={setDescription}
									onFocus={() =>
										scrollToInput(descriptionInputRef)
									}
									textAlignVertical='top'
									accessibilityLabel="Description de l'entreprise"
									style={{
										minHeight: 132,
										paddingHorizontal: 16,
										paddingTop: 14,
										paddingBottom: 14,
										fontSize: 16,
										lineHeight: 22,
										fontFamily: "Inter_400Regular",
										color: palette.text,
									}}
								/>
							</View>
						</FormSection>
					</Animated.View>
				</ScrollView>
			</KeyboardAvoidingView>

			{/* Bouton fixe bas de page */}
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
				<PrimaryButton
					palette={palette}
					label={isSubmitting ? "Enregistrement…" : "Enregistrer"}
					loading={isSubmitting}
					onPress={handleUpdateCompany}
				/>
			</View>
		</View>
	);
};

export default UpdateCompany;
