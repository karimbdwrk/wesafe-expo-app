import React, { useState, useCallback, useRef } from "react";
import {
	ScrollView,
	View,
	Pressable,
	TextInput,
	KeyboardAvoidingView,
	Platform,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import DateTimePickerModal from "react-native-modal-datetime-picker";

import { Text } from "@/components/ui/text";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogContent,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/toast";
import {
	Actionsheet,
	ActionsheetBackdrop,
	ActionsheetContent,
	ActionsheetDragIndicatorWrapper,
	ActionsheetDragIndicator,
} from "@/components/ui/actionsheet";
import {
	CATEGORY as CATEGORIES,
	getCategoryLabel,
} from "@/constants/categories";
import CustomToast from "@/components/CustomToast";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import {
	FormSection,
	FormRow,
	RowInput,
	PickerRow,
	PrimaryButton,
	SheetHeader,
	CheckRow,
} from "@/components/FormKit";
import {
	Plus,
	MapPin,
	Briefcase,
	Trash2,
	X,
	CheckCircle,
	AlertCircle,
	AlertTriangle,
} from "lucide-react-native";

import { useDataContext } from "@/context/DataContext";
import Colors from "@/constants/Colors";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

const CATEGORY_GROUP_LABELS = {
	surveillance_humaine: "Surveillance humaine",
	securite_incendie: "Sécurité Incendie",
	cynophile: "Cynophile",
	protection_rapprochee: "Protection Rapprochée",
	transport_fonds: "Transport de Fonds",
	videoprotection: "Vidéoprotection",
	surete_aeroportuaire: "Sûreté Aéroportuaire",
	encadrement: "Encadrement",
	specialisation: "Spécialisations",
};

/** Durée lisible entre deux dates (fin absente = aujourd'hui). */
const formatDuration = (start, end) => {
	if (!start) return "";
	const s = new Date(start);
	const e = end ? new Date(end) : new Date();
	let months =
		(e.getFullYear() - s.getFullYear()) * 12 +
		(e.getMonth() - s.getMonth()) +
		1;
	if (months < 1) months = 1;
	const years = Math.floor(months / 12);
	const rest = months % 12;
	return [
		years ? `${years} an${years > 1 ? "s" : ""}` : null,
		rest ? `${rest} mois` : null,
	]
		.filter(Boolean)
		.join(" ");
};

const CurriculumScreen = () => {
	const { user } = useAuth();
	const { getAll, create, update, remove, trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const bg = isDark ? Colors.dark.background : Colors.light.background;
	const cardBg = isDark
		? Colors.dark.cardBackground
		: Colors.light.cardBackground;
	const cardBorder = isDark ? Colors.dark.border : Colors.light.border;
	const textPrimary = isDark ? Colors.dark.text : Colors.light.text;
	const textSecondary = isDark ? Colors.dark.muted : Colors.light.muted;
	const tint = isDark ? Colors.dark.tint : Colors.light.tint;
	const toast = useToast();
	const router = useRouter();

	const [experiences, setExperiences] = useState([]);
	const [loading, setLoading] = useState(false);
	const [listLoaded, setListLoaded] = useState(false);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [expToDelete, setExpToDelete] = useState(null);

	// États pour le formulaire
	const [showCategorySheet, setShowCategorySheet] = useState(false);
	const [isSheetOpen, setIsSheetOpen] = useState(false);
	const [editingId, setEditingId] = useState(null);
	const [title, setTitle] = useState("");
	const [company, setCompany] = useState("");
	const [location, setLocation] = useState("");
	const [description, setDescription] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [category, setCategory] = useState("");
	const [isStartDatePickerVisible, setStartDatePickerVisibility] =
		useState(false);
	const [isEndDatePickerVisible, setEndDatePickerVisibility] = useState(false);

	const scrollViewRef = useRef(null);
	const formScrollRef = useRef(null);
	const titleRef = useRef(null);
	const companyRef = useRef(null);
	const locationRef = useRef(null);
	const descriptionRef = useRef(null);

	const scrollToInput = (inputRef, offset = 120) => {
		if (inputRef.current && formScrollRef.current) {
			setTimeout(() => {
				inputRef.current.measureLayout(
					formScrollRef.current,
					(x, y) => {
						formScrollRef.current.scrollTo({
							y: y - offset,
							animated: true,
						});
					},
					() => {},
				);
			}, 100);
		}
	};

	const loadData = async () => {
		try {
			const { data } = await getAll(
				"experiences",
				"*",
				`&profile_id=eq.${user.id}`,
				1,
				100,
				"start_date.desc",
			);
			setExperiences(data || []);
		} catch (error) {
			console.error("Erreur chargement expériences:", error);
		} finally {
			setListLoaded(true);
		}
	};

	useFocusEffect(
		useCallback(() => {
			loadData();
		}, []),
	);

	const resetForm = () => {
		setTitle("");
		setCompany("");
		setLocation("");
		setDescription("");
		setStartDate("");
		setEndDate("");
		setCategory("");
		setEditingId(null);
		setIsSheetOpen(false);
	};

	const handleEdit = (exp) => {
		setEditingId(exp.id);
		setTitle(exp.title || "");
		setCompany(exp.company || "");
		setLocation(exp.location || "");
		setDescription(exp.description || "");
		setStartDate(exp.start_date || "");
		setEndDate(exp.end_date || "");
		setCategory(exp.category || "");
		setIsSheetOpen(true);
	};

	const handleDelete = (exp) => {
		setExpToDelete(exp);
		setShowDeleteDialog(true);
	};

	const confirmDelete = async () => {
		if (!expToDelete) return;

		try {
			await remove("experiences", expToDelete.id);
			trackActivity("experience_deleted");
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={CheckCircle}
						color={isDark ? Colors.dark.success : Colors.light.success}
						title='Succès'
						description='Expérience supprimée'
					/>
				),
			});
			setShowDeleteDialog(false);
			setExpToDelete(null);
			loadData();
		} catch (error) {
			console.error("Erreur suppression:", error);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Erreur'
						description='Impossible de supprimer'
					/>
				),
			});
		} finally {
			setShowDeleteDialog(false);
			setExpToDelete(null);
		}
	};

	const handleSubmit = async () => {
		if (!title || !startDate || !category) {
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertTriangle}
						color={isDark ? Colors.dark.warning : Colors.light.warning}
						title='Attention'
						description='Veuillez remplir les champs obligatoires'
					/>
				),
			});
			return;
		}

		setLoading(true);
		try {
			const expData = {
				profile_id: user.id,
				title,
				company,
				location,
				description,
				start_date: startDate,
				end_date: endDate,
				category,
			};

			if (editingId) {
				await update("experiences", editingId, expData);
				trackActivity("experience_updated");
				toast.show({
					placement: "top",
					duration: 3000,
					render: ({ id }) => (
						<CustomToast
							id={id}
							icon={CheckCircle}
							color={isDark ? Colors.dark.success : Colors.light.success}
							title='Succès'
							description='Expérience modifiée'
						/>
					),
				});
			} else {
				await create("experiences", expData);
				trackActivity("experience_created");
				toast.show({
					placement: "top",
					duration: 3000,
					render: ({ id }) => (
						<CustomToast
							id={id}
							icon={CheckCircle}
							color={isDark ? Colors.dark.success : Colors.light.success}
							title='Succès'
							description='Expérience ajoutée'
						/>
					),
				});
			}

			resetForm();
			loadData();
		} catch (error) {
			console.error("Erreur:", error);
			toast.show({
				placement: "top",
				duration: 3000,
				render: ({ id }) => (
					<CustomToast
						id={id}
						icon={AlertCircle}
						color={isDark ? Colors.dark.danger : Colors.light.danger}
						title='Erreur'
						description='Une erreur est survenue'
					/>
				),
			});
		} finally {
			setLoading(false);
		}
	};

	const formatDate = (dateString) => {
		if (!dateString) return "";
		return new Date(dateString).toLocaleDateString("fr-FR", {
			month: "long",
			year: "numeric",
		});
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();

	const openCreate = () => setIsSheetOpen(true);

	const totalMonths = experiences.reduce((sum, exp) => {
		if (!exp.start_date) return sum;
		const s = new Date(exp.start_date);
		const e = exp.end_date ? new Date(exp.end_date) : new Date();
		return (
			sum +
			Math.max(
				1,
				(e.getFullYear() - s.getFullYear()) * 12 +
					(e.getMonth() - s.getMonth()) +
					1,
			)
		);
	}, 0);
	const totalYears = Math.floor(totalMonths / 12);

	const groupedCategories = CATEGORIES.reduce((acc, cat) => {
		if (!acc[cat.category]) acc[cat.category] = [];
		acc[cat.category].push(cat);
		return acc;
	}, {});

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			{/* Sélecteurs de date */}
			<DateTimePickerModal
				isVisible={isStartDatePickerVisible}
				mode='date'
				onConfirm={(date) => {
					setStartDate(date.toISOString().split("T")[0]);
					setStartDatePickerVisibility(false);
				}}
				onCancel={() => setStartDatePickerVisibility(false)}
				locale='fr_FR'
				confirmTextIOS='Valider'
				cancelTextIOS='Annuler'
				maximumDate={new Date()}
			/>
			<DateTimePickerModal
				isVisible={isEndDatePickerVisible}
				mode='date'
				onConfirm={(date) => {
					setEndDate(date.toISOString().split("T")[0]);
					setEndDatePickerVisibility(false);
				}}
				onCancel={() => setEndDatePickerVisibility(false)}
				locale='fr_FR'
				confirmTextIOS='Valider'
				cancelTextIOS='Annuler'
				minimumDate={startDate ? new Date(startDate) : undefined}
				maximumDate={new Date()}
			/>

			<ScrollView
				ref={scrollViewRef}
				keyboardShouldPersistTaps='handled'
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: Math.max(insets.bottom, 16) + 32,
				}}>
				{!listLoaded ? (
					<View style={{ gap: 16 }}>
						<Skeleton width='100%' height={56} radius={12} />
						{[1, 2, 3].map((i) => (
							<View key={i} style={{ flexDirection: "row", gap: 16 }}>
								<Skeleton width={12} height={12} radius={6} />
								<View style={{ flex: 1, gap: 8 }}>
									<Skeleton width='60%' height={18} />
									<Skeleton width='40%' height={14} />
									<Skeleton width='50%' height={13} />
								</View>
							</View>
						))}
					</View>
				) : experiences.length === 0 ? (
					/* === État vide === */
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{
							alignItems: "center",
							paddingTop: 80,
							paddingHorizontal: 16,
							gap: 12,
						}}>
						<View
							style={{
								width: 56,
								height: 56,
								borderRadius: 16,
								backgroundColor: palette.tint20,
								alignItems: "center",
								justifyContent: "center",
							}}>
							<Briefcase size={26} color={palette.tint} />
						</View>
						<Text
							style={{
								fontSize: 20,
								lineHeight: 24,
								letterSpacing: -0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
							}}>
							Votre CV est vide
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							Ajoutez vos expériences : les recruteurs les consultent avant de
							vous sélectionner.
						</Text>
						<PrimaryButton
							palette={palette}
							label='Ajouter une expérience'
							onPress={openCreate}
							height={48}
							style={{ marginTop: 12, alignSelf: "stretch" }}
						/>
					</Animated.View>
				) : (
					<Animated.View entering={FadeIn.duration(200)} style={{ gap: 24 }}>
						{/* === Résumé + ajout === */}
						<View
							style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									style={{
										fontSize: 20,
										lineHeight: 24,
										letterSpacing: -0.2,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									{experiences.length} expérience
									{experiences.length > 1 ? "s" : ""}
								</Text>
								{totalMonths > 0 && (
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											color: palette.muted,
										}}>
										{totalYears >= 1
											? `Environ ${totalYears} an${totalYears > 1 ? "s" : ""} dans la sécurité`
											: `${totalMonths} mois d'expérience`}
									</Text>
								)}
							</View>
							<PressableScale
								onPress={openCreate}
								accessibilityRole='button'
								accessibilityLabel='Ajouter une expérience'
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 6,
									height: 36,
									paddingHorizontal: 14,
									borderRadius: 18,
									backgroundColor: palette.tint20,
								}}>
								<Plus size={16} color={palette.tint} strokeWidth={2.5} />
								<Text
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.tint,
									}}>
									Ajouter
								</Text>
							</PressableScale>
						</View>

						{/* === Frise des expériences === */}
						<View>
							{experiences.map((exp, index) => {
								const isCurrent = !exp.end_date;
								const isLast = index === experiences.length - 1;
								return (
									<View key={exp.id} style={{ flexDirection: "row", gap: 14 }}>
										{/* Rail */}
										<View style={{ width: 12, alignItems: "center" }}>
											<View
												style={{
													width: 12,
													height: 12,
													borderRadius: 6,
													marginTop: 20,
													backgroundColor: isCurrent
														? palette.tint
														: palette.cardBackground,
													borderWidth: 2,
													borderColor: isCurrent
														? palette.tint
														: palette.border,
												}}
											/>
											{!isLast && (
												<View
													style={{
														flex: 1,
														width: 2,
														marginTop: 4,
														backgroundColor: palette.border,
													}}
												/>
											)}
										</View>

										{/* Carte */}
										<PressableScale
											onPress={() => handleEdit(exp)}
											pressedScale={0.98}
											accessibilityRole='button'
											accessibilityLabel={`${exp.title}${exp.company ? `, ${exp.company}` : ""}. Modifier`}
											style={{
												flex: 1,
												marginBottom: isLast ? 0 : 12,
												padding: 16,
												gap: 10,
												borderRadius: 12,
												borderWidth: 1,
												borderColor: palette.border,
												backgroundColor: palette.cardBackground,
											}}>
											<View
												style={{
													flexDirection: "row",
													alignItems: "flex-start",
													gap: 8,
												}}>
												<View style={{ flex: 1, gap: 2 }}>
													<Text
														style={{
															fontSize: 17,
															lineHeight: 22,
															fontFamily: "Inter_600SemiBold",
															color: palette.text,
														}}>
														{exp.title}
													</Text>
													{exp.company ? (
														<Text
															style={{
																fontSize: 15,
																lineHeight: 20,
																color: palette.textSecondary,
															}}>
															{exp.company}
														</Text>
													) : null}
												</View>
												<Pressable
													onPress={() => handleDelete(exp)}
													hitSlop={10}
													accessibilityRole='button'
													accessibilityLabel={`Supprimer ${exp.title}`}
													style={({ pressed }) => ({
														width: 32,
														height: 32,
														borderRadius: 16,
														alignItems: "center",
														justifyContent: "center",
														backgroundColor: pressed
															? palette.danger20
															: "transparent",
													})}>
													<Trash2 size={16} color={palette.muted} />
												</Pressable>
											</View>

											<View style={{ gap: 4 }}>
												<Text
													style={{
														fontSize: 13,
														lineHeight: 18,
														color: palette.muted,
													}}>
													<Text
														style={{
															color: isCurrent ? palette.tint : palette.muted,
															fontFamily: isCurrent
																? "Inter_600SemiBold"
																: "Inter_400Regular",
														}}>
														{formatDate(exp.start_date)} –{" "}
														{exp.end_date
															? formatDate(exp.end_date)
															: "Aujourd'hui"}
													</Text>
													{exp.start_date
														? `  ·  ${formatDuration(exp.start_date, exp.end_date)}`
														: ""}
												</Text>
												{exp.location ? (
													<View
														style={{
															flexDirection: "row",
															alignItems: "center",
															gap: 4,
														}}>
														<MapPin size={13} color={palette.muted} />
														<Text
															style={{
																fontSize: 13,
																lineHeight: 18,
																color: palette.muted,
															}}>
															{exp.location}
														</Text>
													</View>
												) : null}
											</View>

											{exp.category ? (
												<View
													style={{
														alignSelf: "flex-start",
														paddingHorizontal: 8,
														paddingVertical: 4,
														borderRadius: 6,
														backgroundColor: palette.muted20,
													}}>
													<Text
														style={{
															fontSize: 12,
															lineHeight: 16,
															fontFamily: "Inter_600SemiBold",
															color: palette.text,
														}}>
														{getCategoryLabel(exp.category)}
													</Text>
												</View>
											) : null}

											{exp.description ? (
												<Text
													numberOfLines={4}
													style={{
														fontSize: 14,
														lineHeight: 20,
														color: palette.textSecondary,
													}}>
													{exp.description}
												</Text>
											) : null}
										</PressableScale>
									</View>
								);
							})}
						</View>
					</Animated.View>
				)}
			</ScrollView>

			{/* Confirmation de suppression */}
			<AlertDialog
				isOpen={showDeleteDialog}
				onClose={() => {
					setShowDeleteDialog(false);
					setExpToDelete(null);
				}}>
				<AlertDialogBackdrop />
				<AlertDialogContent
					style={{
						backgroundColor: palette.cardBackground,
						borderRadius: 20,
						borderWidth: 1,
						borderColor: palette.border,
						padding: 24,
					}}>
					<View style={{ alignItems: "center", gap: 8 }}>
						<Text
							style={{
								fontSize: 20,
								lineHeight: 24,
								letterSpacing: -0.2,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
								textAlign: "center",
							}}>
							Supprimer cette expérience ?
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							{expToDelete
								? `« ${expToDelete.title}${expToDelete.company ? ` · ${expToDelete.company}` : ""} » sera retirée de votre CV. Cette action est irréversible.`
								: "Cette action est irréversible."}
						</Text>
					</View>
					<View style={{ flexDirection: "row", gap: 12, marginTop: 24 }}>
						<PressableScale
							onPress={() => {
								setShowDeleteDialog(false);
								setExpToDelete(null);
							}}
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
							onPress={confirmDelete}
							accessibilityRole='button'
							style={{
								flex: 1,
								height: 48,
								borderRadius: 12,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.danger,
							}}>
							<Text
								style={{
									fontSize: 16,
									fontFamily: "Inter_600SemiBold",
									color: "#FFFFFF",
								}}>
								Supprimer
							</Text>
						</PressableScale>
					</View>
				</AlertDialogContent>
			</AlertDialog>

			{/* Feuille — ajout / modification d'une expérience */}
			<Actionsheet isOpen={isSheetOpen} onClose={resetForm}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						paddingBottom: 0,
						paddingHorizontal: 0,
						maxHeight: "92%",
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader
						palette={palette}
						title={editingId ? "Modifier l'expérience" : "Nouvelle expérience"}
						actionLabel='Annuler'
						onAction={resetForm}
					/>

					<KeyboardAvoidingView
						behavior={Platform.OS === "ios" ? "padding" : "height"}
						style={{ width: "100%" }}>
						<ScrollView
							ref={formScrollRef}
							keyboardShouldPersistTaps='handled'
							showsVerticalScrollIndicator={false}
							contentContainerStyle={{
								paddingHorizontal: 20,
								paddingBottom: 40,
								gap: 24,
							}}>
							<FormSection palette={palette} title='Poste'>
								<FormRow
									palette={palette}
									label='Intitulé'
									required
									rowRef={titleRef}>
									<RowInput
										palette={palette}
										placeholder='Agent de sécurité'
										value={title}
										onChangeText={setTitle}
										onFocus={() => scrollToInput(titleRef)}
										autoCapitalize='sentences'
									/>
								</FormRow>
								<FormRow
									palette={palette}
									label='Entreprise'
									rowRef={companyRef}>
									<RowInput
										palette={palette}
										placeholder='Nom de la société'
										value={company}
										onChangeText={setCompany}
										onFocus={() => scrollToInput(companyRef)}
										textContentType='organizationName'
									/>
								</FormRow>
								<FormRow palette={palette} label='Lieu' rowRef={locationRef}>
									<RowInput
										palette={palette}
										placeholder='Paris'
										value={location}
										onChangeText={setLocation}
										onFocus={() => scrollToInput(locationRef)}
										textContentType='addressCity'
									/>
								</FormRow>
								<PickerRow
									palette={palette}
									label='Métier *'
									value={category ? getCategoryLabel(category) : ""}
									placeholder='Choisir'
									onPress={() => setShowCategorySheet(true)}
									last
								/>
							</FormSection>

							<FormSection palette={palette} title='Période'>
								<PickerRow
									palette={palette}
									label='Début *'
									value={startDate ? formatDate(startDate) : ""}
									placeholder='Choisir'
									onPress={() => setStartDatePickerVisibility(true)}
								/>
								<FormRow palette={palette} label='Fin' last>
									<Pressable
										onPress={() => setEndDatePickerVisibility(true)}
										accessibilityRole='button'
										accessibilityLabel={`Date de fin : ${endDate ? formatDate(endDate) : "en poste"}`}
										style={{ flex: 1, paddingVertical: 15 }}>
										<Text
											style={{
												fontSize: 16,
												lineHeight: 21,
												color: endDate ? palette.text : palette.tint,
											}}>
											{endDate ? formatDate(endDate) : "En poste actuellement"}
										</Text>
									</Pressable>
									{endDate ? (
										<Pressable
											onPress={() => setEndDate("")}
											hitSlop={10}
											accessibilityRole='button'
											accessibilityLabel='Toujours en poste'>
											<X size={16} color={palette.muted} />
										</Pressable>
									) : null}
								</FormRow>
							</FormSection>

							<FormSection palette={palette} title='Missions'>
								<View ref={descriptionRef}>
									<TextInput
										placeholder='Décrivez vos missions et responsabilités…'
										placeholderTextColor={palette.muted}
										value={description}
										onChangeText={setDescription}
										onFocus={() => scrollToInput(descriptionRef, 80)}
										multiline
										textAlignVertical='top'
										style={{
											minHeight: 120,
											padding: 16,
											fontSize: 16,
											lineHeight: 22,
											fontFamily: "Inter_400Regular",
											color: palette.text,
										}}
									/>
								</View>
							</FormSection>

							<PrimaryButton
								palette={palette}
								label={
									loading
										? "Enregistrement…"
										: editingId
											? "Enregistrer les modifications"
											: "Ajouter au CV"
								}
								loading={loading}
								disabled={!title || !startDate || !category}
								onPress={handleSubmit}
							/>
						</ScrollView>
					</KeyboardAvoidingView>
				</ActionsheetContent>
			</Actionsheet>

			{/* Feuille — Métier */}
			<Actionsheet
				isOpen={showCategorySheet}
				onClose={() => setShowCategorySheet(false)}>
				<ActionsheetBackdrop />
				<ActionsheetContent
					style={{
						backgroundColor: palette.cardBackground,
						maxHeight: "80%",
						paddingBottom: 0,
						paddingHorizontal: 0,
					}}>
					<ActionsheetDragIndicatorWrapper>
						<ActionsheetDragIndicator />
					</ActionsheetDragIndicatorWrapper>
					<SheetHeader palette={palette} title='Métier' />
					<ScrollView
						showsVerticalScrollIndicator={false}
						style={{ width: "100%" }}
						contentContainerStyle={{
							paddingHorizontal: 20,
							paddingBottom: 48,
							gap: 24,
						}}>
						{Object.entries(groupedCategories).map(([groupKey, items]) => (
							<FormSection
								key={groupKey}
								palette={palette}
								title={CATEGORY_GROUP_LABELS[groupKey] || groupKey}>
								{items.map((cat, i) => (
									<CheckRow
										key={cat.id}
										palette={palette}
										badge={cat.acronym}
										label={cat.name}
										selected={category === cat.id}
										onPress={() => {
											setCategory(cat.id);
											setShowCategorySheet(false);
										}}
										last={i === items.length - 1}
									/>
								))}
							</FormSection>
						))}
					</ScrollView>
				</ActionsheetContent>
			</Actionsheet>
		</View>
	);
};

export default CurriculumScreen;
