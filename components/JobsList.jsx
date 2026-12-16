import React, { useState, useEffect, useCallback, useRef } from "react";
import {
	ScrollView,
	View,
	RefreshControl,
	Platform,
	Pressable,
	TextInput,
	KeyboardAvoidingView,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useFocusEffect } from "expo-router";
import axios from "axios";

import { Text } from "@/components/ui/text";
import {
	Actionsheet,
	ActionsheetContent,
	ActionsheetDragIndicator,
	ActionsheetDragIndicatorWrapper,
	ActionsheetBackdrop,
	ActionsheetScrollView,
} from "@/components/ui/actionsheet";
import {
	Slider,
	SliderThumb,
	SliderTrack,
	SliderFilledTrack,
} from "@/components/ui/slider";

import JobCard from "@/components/JobCard";
import PressableScale from "@/components/PressableScale";
import { JobCardSkeleton } from "@/components/HomeSection";

import {
	ChevronLeft,
	ChevronRight,
	SlidersHorizontal,
	Search,
	SearchX,
	X,
	MapPin,
	Check,
} from "lucide-react-native";

import { useDataContext } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { CATEGORY } from "@/constants/categories";

const CONTRACT_OPTIONS = [
	{ label: "CDI", value: "CDI" },
	{ label: "CDD", value: "CDD" },
];
const WORK_TIME_OPTIONS = [
	{ label: "Temps plein", value: "fulltime" },
	{ label: "Temps partiel", value: "parttime" },
];
// Recherches rapides proposées dans la feuille de recherche
const KEYWORD_SUGGESTIONS = [
	"Agent de sécurité",
	"SSIAP",
	"Cynophile",
	"Événementiel",
	"Rondier",
	"Magasin",
];

/** Pastille sélectionnable (filtres). */
const ChoiceChip = ({ palette, label, selected, onPress }) => (
	<PressableScale
		onPress={onPress}
		pressedScale={0.95}
		accessibilityRole='button'
		accessibilityState={{ selected }}
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 6,
			paddingHorizontal: 14,
			height: 36,
			borderRadius: 18,
			backgroundColor: selected ? palette.tint : palette.muted20,
		}}>
		{selected && <Check size={14} color='#FFFFFF' strokeWidth={3} />}
		<Text
			style={{
				fontSize: 14,
				fontFamily: selected ? "Inter_600SemiBold" : "Inter_500Medium",
				color: selected ? "#FFFFFF" : palette.text,
			}}>
			{label}
		</Text>
	</PressableScale>
);

/** Titre de section d'une feuille. */
const SheetSection = ({ palette, title, trailing, children }) => (
	<View style={{ gap: 12 }}>
		<View
			style={{
				flexDirection: "row",
				justifyContent: "space-between",
				alignItems: "center",
			}}>
			<Text
				accessibilityRole='header'
				style={{
					fontSize: 13,
					lineHeight: 18,
					letterSpacing: 0.2,
					fontFamily: "Inter_600SemiBold",
					color: palette.muted,
					textTransform: "uppercase",
				}}>
				{title}
			</Text>
			{trailing}
		</View>
		{children}
	</View>
);

/** En-tête de feuille : titre + action secondaire à droite. */
const SheetHeader = ({ palette, title, actionLabel, onAction }) => (
	<View
		style={{
			width: "100%",
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			paddingHorizontal: 20,
			paddingTop: 8,
			paddingBottom: 16,
		}}>
		<Text
			style={{
				fontSize: 22,
				lineHeight: 28,
				letterSpacing: -0.3,
				fontFamily: "Inter_700Bold",
				color: palette.text,
			}}>
			{title}
		</Text>
		{onAction && (
			<Pressable
				onPress={onAction}
				hitSlop={10}
				accessibilityRole='button'
				style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
				<Text
					style={{
						fontSize: 15,
						fontFamily: "Inter_500Medium",
						color: palette.tint,
					}}>
					{actionLabel}
				</Text>
			</Pressable>
		)}
	</View>
);

/** Bouton principal en pied de feuille. */
const PrimaryButton = ({ palette, label, onPress }) => (
	<PressableScale
		onPress={onPress}
		accessibilityRole='button'
		style={{
			height: 52,
			borderRadius: 12,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: palette.tint,
		}}>
		<Text
			style={{
				fontSize: 17,
				fontFamily: "Inter_600SemiBold",
				color: "#FFFFFF",
			}}>
			{label}
		</Text>
	</PressableScale>
);

const ITEMS_PER_PAGE = 100;

// Génère toutes les variantes accentuées/désaccentuées d'un mot
// pour rendre la recherche insensible aux accents côté client
const ACCENT_MAP = {
	e: ["é", "è", "ê", "ë"],
	a: ["à", "â", "ä"],
	u: ["ù", "û", "ü"],
	i: ["î", "ï"],
	o: ["ô"],
	c: ["ç"],
};

const buildAccentVariants = (kw) => {
	const lower = kw.toLowerCase();
	const stripped = lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
	const variants = new Set([lower, stripped]);
	const uniqueLetters = [...new Set(stripped.split(""))];
	for (const letter of uniqueLetters) {
		if (ACCENT_MAP[letter]) {
			for (const accented of ACCENT_MAP[letter]) {
				variants.add(stripped.replaceAll(letter, accented));
			}
		}
	}
	return [...variants];
};

export default function JobsList({
	pageNbr = 1,
	itemsPerPage = ITEMS_PER_PAGE,
	isLastMinute = false,
	// Marge basse supplémentaire sous la pagination (écran empilé, sans barre d'onglets)
	bottomInset = isLastMinute,
	header = null,
}) {
	const scrollRef = useRef(null);
	const keywordsInputRef = useRef(null);
	const { userProfile } = useAuth();
	const { getAll, create } = useDataContext();
	const { isDark } = useTheme();

	const [showActionsheet, setShowActionsheet] = React.useState(false);
	const handleClose = () => setShowActionsheet(false);

	// single source of truth for sheets: null | 'values' | 'keywords'
	const [activeSheet, setActiveSheet] = useState(null);

	// filters & UI state
	const [values, setValues] = useState([]);
	const [contractTypes, setContractTypes] = useState([]);
	const [workingTimes, setWorkingTimes] = useState([]);
	const [filters, setFilters] = useState("");
	const [keywords, setKeywords] = useState("");

	// geo / city autocomplete
	const [userLat, setUserLat] = useState(userProfile?.latitude || null);
	const [userLon, setUserLon] = useState(userProfile?.longitude || null);
	const [userCity, setUserCity] = useState("");
	const [userCitySelected, setUserCitySelected] = useState(false);
	const [selectedCityName, setSelectedCityName] = useState("");
	const [results, setResults] = useState([]);
	const [distanceKm, setDistanceKm] = useState(0);

	// jobs data + pagination
	const [isLoading, setIsLoading] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [page, setPage] = useState(pageNbr);
	const [jobs, setJobs] = useState([]);
	const [totalCount, setTotalCount] = useState(0);
	const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));

	useEffect(() => {
		console.log(
			"🔄 JobsList useEffect - filters:",
			filters,
			"keywords:",
			keywords,
		);
	}, [filters]);

	// open/close helpers
	const handleOpenBottomSheet = (type) => {
		scrollRef.current?.scrollTo({ y: 0, animated: true });
		const previousSheet = activeSheet;
		setActiveSheet(type);
		if (type === "values") {
			// toujours reset le keyword en ouvrant values
			// le useEffect filter se chargera de recalculer filters="" automatiquement
			setPage(1);
			setKeywords("");
		} else if (type === "keywords") {
			// reset et reload uniquement si on venait de values
			if (previousSheet === "values") {
				setPage(1);
				setValues([]);
				setDistanceKm(0);
			}
		}
	};
	const handleCloseSheet = () => setActiveSheet(null);

	useEffect(() => {
		if (activeSheet === "keywords") {
			const t = setTimeout(() => keywordsInputRef.current?.focus(), 300);
			return () => clearTimeout(t);
		}
	}, [activeSheet]);

	// Recherche par code postal — cache Supabase d'abord, sinon API gouv
	useEffect(() => {
		if (!userCity || userCity.length !== 5) {
			setResults([]);
			return;
		}
		const id = setTimeout(async () => {
			// 1. Vérifier le cache Supabase
			try {
				const { data: cached } = await getAll(
					"cities",
					"*",
					`&postcode=eq.${userCity}`,
					1,
					50,
				);
				if (cached && cached.length > 0) {
					console.log("📦 Villes depuis cache Supabase:", cached);
					setResults(cached);
					return;
				}
			} catch (cacheErr) {
				console.warn("Cache cities indisponible:", cacheErr?.message);
			}

			// 2. Fallback API gouv
			try {
				const res = await axios.get(
					`https://geo.api.gouv.fr/communes?codePostal=${userCity}&fields=nom,code,codeDepartement,codeRegion&geometry=centre&format=geojson`,
				);
				const features = res.data.features || [];
				const normalized = features.map((f) => ({
					postcode: userCity,
					code: f.properties.code,
					nom: f.properties.nom,
					department_code: f.properties.codeDepartement,
					region_code: f.properties.codeRegion,
					latitude: f.geometry?.coordinates?.[1] ?? null,
					longitude: f.geometry?.coordinates?.[0] ?? null,
				}));
				// Sauvegarder en background
				normalized.forEach((city) => {
					create("cities", city).catch((e) =>
						console.warn("Erreur save city:", e?.message),
					);
				});
				console.log("🌐 Villes depuis API:", normalized);
				setResults(normalized);
			} catch (err) {
				console.error("Erreur géolocalisation:", err);
			}
		}, 300);
		return () => clearTimeout(id);
	}, [userCity]);

	// bounding box helper
	const getBoundingBox = (centerLat, centerLon, distanceKm) => {
		if (centerLat == null || centerLon == null) return {};
		const earthRadiusKm = 6371;
		const centerLatRad = (centerLat * Math.PI) / 180;
		const deltaLat = (distanceKm / earthRadiusKm) * (180 / Math.PI);
		const deltaLon =
			(distanceKm / (earthRadiusKm * Math.cos(centerLatRad))) * (180 / Math.PI);
		return {
			minLat: centerLat - deltaLat,
			maxLat: centerLat + deltaLat,
			minLon: centerLon - deltaLon,
			maxLon: centerLon + deltaLon,
		};
	};

	// sync userProfile coords when focus
	useFocusEffect(
		useCallback(() => {
			if (userProfile && !userCity) {
				setUserLat(userProfile.latitude);
				setUserLon(userProfile.longitude);
				setUserCity(userProfile.postcode || "");
				setSelectedCityName(userProfile.city || "");
				setUserCitySelected(Boolean(userProfile?.city));
				setDistanceKm(0);
			}
		}, [userProfile]),
	);

	// load jobs
	const loadDataJobs = useCallback(async () => {
		setIsLoading(true);
		try {
			// Limite max : 7 jours après création
			const limit7d = new Date(
				Date.now() - 7 * 24 * 60 * 60 * 1000,
			).toISOString();
			// Pour les annonces LM avec une start_date : masquer dès le lendemain de la mission
			const today = new Date();
			today.setHours(0, 0, 0, 0);
			const todayISO = today.toISOString().split("T")[0];

			const lmFilters = isLastMinute
				? `&created_at=gte.${limit7d}&or=(start_date.is.null,start_date.gte.${todayISO})`
				: "";

			const { data, totalCount } = await getAll(
				"jobs",
				"*,companies(logo_url, name, subscription_status)",
				`&status=eq.published&is_archived=eq.false${filters}&isLastMinute=eq.${isLastMinute}${lmFilters}`,
				page,
				itemsPerPage,
				"created_at.desc",
			);

			console.log(totalCount, "annonces chargées avec les filtres:");

			// Priorité absolue : 0 = meilleur
			// 0 sponsorisé premium  1 sponsorisé standard_plus  2 sponsorisé reste
			// 3 non-sponsorisé premium  4 non-sponsorisé standard_plus  5 non-sponsorisé reste
			const TIER = { premium: 0, standard_plus: 1 };
			const now = new Date();
			now.setHours(0, 0, 0, 0);
			const isActiveSponsorship = (job) =>
				job.sponsorship_date != null && new Date(job.sponsorship_date) >= now;
			const getSortPriority = (job) => {
				const tier = TIER[job.companies?.subscription_status] ?? 2;
				return isActiveSponsorship(job) ? tier : tier + 3;
			};

			const sorted = (data || []).slice().sort((a, b) => {
				const diff = getSortPriority(a) - getSortPriority(b);
				if (diff !== 0) return diff;
				return new Date(b.created_at) - new Date(a.created_at);
			});

			setJobs(sorted);
			setTotalCount(totalCount || 0);
		} catch (err) {
			console.error("Erreur chargement jobs:", err);
		} finally {
			setIsLoading(false);
		}
	}, [filters, page, itemsPerPage, isLastMinute, getAll]);

	useEffect(() => {
		loadDataJobs();
	}, [loadDataJobs]);

	// filter builder unique — keywords OU values/distance, jamais les deux ensemble
	useEffect(() => {
		if (keywords.trim() !== "") {
			const variants = buildAccentVariants(keywords.trim());
			const fields = ["title", "description", "category"];
			const conditions = variants.flatMap((t) =>
				fields.map((f) => `${f}.ilike.*${t}*`),
			);
			setFilters(`&or=(${conditions.join(",")})`);
		} else {
			let filterString = "";
			if (values.length > 0) {
				const formatted = values.map((c) => `"${c}"`).join(",");
				filterString += `&category=in.(${formatted})`;
			}
			if (contractTypes.length > 0) {
				const formatted = contractTypes.map((c) => `"${c}"`).join(",");
				filterString += `&contract_type=in.(${formatted})`;
			}
			if (workingTimes.length > 0) {
				const formatted = workingTimes.map((c) => `"${c}"`).join(",");
				filterString += `&work_time=in.(${formatted})`;
			}
			if (userLat != null && userLon != null && distanceKm > 0) {
				const bbox = getBoundingBox(userLat, userLon, distanceKm);
				if (bbox.minLat !== undefined) {
					filterString += `&latitude=gte.${bbox.minLat}&latitude=lte.${bbox.maxLat}`;
					filterString += `&longitude=gte.${bbox.minLon}&longitude=lte.${bbox.maxLon}`;
				}
			}
			setFilters(filterString);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		keywords,
		values,
		contractTypes,
		workingTimes,
		distanceKm,
		userLat,
		userLon,
		userCity,
	]);

	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		await loadDataJobs();
		setRefreshing(false);
	}, [loadDataJobs]);

	const handleResetKeywords = () => {
		setKeywords("");
		setValues([]);
		setContractTypes([]);
		setWorkingTimes([]);
		setDistanceKm(0);
		setUserCity("");
		setUserCitySelected(false);
		setFilters("");
		setPage(1);
	};
	const handleRemoveValue = (value) =>
		setValues((prev) => prev.filter((v) => v !== value));
	const handleRemoveContractType = (ct) =>
		setContractTypes((prev) => prev.filter((v) => v !== ct));
	const handleRemoveWorkingTime = (wt) =>
		setWorkingTimes((prev) => prev.filter((v) => v !== wt));

	const handleNext = () => {
		setPage((p) => Math.min(p + 1, totalPages));
		scrollRef.current?.scrollTo({ y: 0, animated: true });
	};
	const handlePrev = () => {
		setPage((p) => Math.max(p - 1, 1));
		scrollRef.current?.scrollTo({ y: 0, animated: true });
	};

	// helper: pick a city from suggestions (comme dans postjob.jsx)
	const pickCity = (item) => {
		setSelectedCityName(item.nom);
		setUserLat(item.latitude);
		setUserLon(item.longitude);
		setUserCitySelected(true);
		if (distanceKm === 0) setDistanceKm(20);
	};

	const palette = isDark ? Colors.dark : Colors.light;

	// Même traitement qu'avant : saisir un mot-clé annule les filtres
	const onKeywordsChange = (text) => {
		setKeywords(text);
		setValues([]);
		setDistanceKm(0);
		setUserCity(userProfile?.postcode || "");
		setSelectedCityName(userProfile?.city || "");
		setUserCitySelected(false);
	};

	const activeFilterCount =
		values.length +
		contractTypes.length +
		workingTimes.length +
		(distanceKm > 0 ? 1 : 0);
	const hasActiveCriteria = activeFilterCount > 0 || !!keywords;
	const resultsLabel = `${totalCount} offre${totalCount > 1 ? "s" : ""}`;
	const seeResultsLabel = isLoading
		? "Recherche…"
		: totalCount > 0
			? `Voir ${resultsLabel}`
			: "Aucune offre";

	const categoryAcronym = (id) =>
		CATEGORY.find((c) => c.id === id)?.acronym || id;

	// Pastilles des critères actifs (retirables)
	const activeChips = [
		...(keywords
			? [
					{
						key: "kw",
						icon: Search,
						label: keywords,
						onRemove: handleResetKeywords,
					},
				]
			: []),
		...(distanceKm > 0
			? [
					{
						key: "dist",
						icon: MapPin,
						label: `${selectedCityName || userCity} · ${distanceKm} km`,
						onRemove: () => setDistanceKm(0),
					},
				]
			: []),
		...contractTypes.map((ct) => ({
			key: `ct-${ct}`,
			label: ct,
			onRemove: () => handleRemoveContractType(ct),
		})),
		...workingTimes.map((wt) => ({
			key: `wt-${wt}`,
			label: wt === "fulltime" ? "Temps plein" : "Temps partiel",
			onRemove: () => handleRemoveWorkingTime(wt),
		})),
		...values.map((v) => ({
			key: `cat-${v}`,
			label: categoryAcronym(v),
			onRemove: () => handleRemoveValue(v),
		})),
	];

	const paginationHeight = bottomInset ? 92 : 76;

	return (
		<>
			{/* === Feuille Filtres === */}
			<Actionsheet
				snapPoints={[85]}
				isOpen={activeSheet === "values"}
				onClose={handleCloseSheet}>
				<ActionsheetBackdrop />
				<KeyboardAvoidingView
					behavior={Platform.OS === "ios" ? "padding" : "height"}
					style={{ width: "100%" }}>
					<ActionsheetContent
						style={{
							backgroundColor: palette.cardBackground,
							paddingHorizontal: 0,
						}}>
						<ActionsheetDragIndicatorWrapper>
							<ActionsheetDragIndicator />
						</ActionsheetDragIndicatorWrapper>
						<SheetHeader
							palette={palette}
							title='Filtres'
							actionLabel='Réinitialiser'
							onAction={activeFilterCount > 0 ? handleResetKeywords : null}
						/>
						<ActionsheetScrollView
							style={{ width: "100%" }}
							contentContainerStyle={{
								paddingHorizontal: 20,
								paddingBottom: 24,
								gap: 28,
							}}>
							{/* Localisation */}
							<SheetSection palette={palette} title='Localisation'>
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 10,
										height: 48,
										paddingHorizontal: 14,
										borderRadius: 12,
										backgroundColor: palette.muted20,
									}}>
									<MapPin size={18} color={palette.muted} />
									<TextInput
										placeholder='Code postal'
										placeholderTextColor={palette.muted}
										keyboardType='numeric'
										maxLength={5}
										value={userCity}
										onChangeText={(text) => {
											const digits = text.replace(/\D/g, "").slice(0, 5);
											setUserCity(digits);
											setUserCitySelected(false);
											setSelectedCityName("");
										}}
										style={{
											flex: 1,
											fontSize: 16,
											fontFamily: "Inter_400Regular",
											color: palette.text,
										}}
									/>
									{userCity ? (
										<Pressable
											onPress={() => {
												setUserCity("");
												setUserCitySelected(false);
												setSelectedCityName("");
												setDistanceKm(0);
											}}
											hitSlop={10}
											accessibilityRole='button'
											accessibilityLabel='Effacer le code postal'>
											<X size={16} color={palette.muted} />
										</Pressable>
									) : null}
								</View>

								{results.length > 0 && (
									<View
										style={{
											borderRadius: 12,
											borderWidth: 1,
											borderColor: palette.border,
											overflow: "hidden",
										}}>
										{results.map((item, i) => {
											const selected = selectedCityName === item.nom;
											return (
												<Pressable
													key={item.code}
													onPress={() => pickCity(item)}
													accessibilityRole='button'
													accessibilityState={{ selected }}
													style={({ pressed }) => ({
														backgroundColor: pressed
															? palette.muted20
															: "transparent",
													})}>
													<View
														style={{
															flexDirection: "row",
															alignItems: "center",
															paddingHorizontal: 14,
															paddingVertical: 12,
															gap: 8,
														}}>
														<Text
															style={{
																flex: 1,
																fontSize: 15,
																fontFamily: selected
																	? "Inter_600SemiBold"
																	: "Inter_400Regular",
																color: palette.text,
															}}>
															{item.nom}
															<Text style={{ color: palette.muted }}>
																{"  "}
																{item.department_code}
															</Text>
														</Text>
														{selected && (
															<Check size={18} color={palette.tint} />
														)}
													</View>
													{i < results.length - 1 && (
														<View
															style={{
																height: 1,
																marginLeft: 14,
																backgroundColor: palette.border,
															}}
														/>
													)}
												</Pressable>
											);
										})}
									</View>
								)}
							</SheetSection>

							{/* Distance */}
							{userCitySelected && (
								<SheetSection
									palette={palette}
									title='Distance'
									trailing={
										<Text
											style={{
												fontSize: 15,
												fontFamily: "Inter_600SemiBold",
												color: distanceKm > 0 ? palette.tint : palette.muted,
											}}>
											{distanceKm > 0 ? `${distanceKm} km` : "Toute la France"}
										</Text>
									}>
									<View style={{ paddingVertical: 8 }}>
										<Slider
											defaultValue={30}
											size='lg'
											orientation='horizontal'
											onChange={(value) => setDistanceKm(value)}
											value={distanceKm}
											minValue={0}
											maxValue={200}
											step={5}>
											<SliderTrack>
												<SliderFilledTrack />
											</SliderTrack>
											<SliderThumb />
										</Slider>
									</View>
								</SheetSection>
							)}

							{/* Type de contrat */}
							<SheetSection palette={palette} title='Type de contrat'>
								<View
									style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
									{CONTRACT_OPTIONS.map((opt) => (
										<ChoiceChip
											key={opt.value}
											palette={palette}
											label={opt.label}
											selected={contractTypes.includes(opt.value)}
											onPress={() =>
												setContractTypes((prev) =>
													prev.includes(opt.value) ? [] : [opt.value],
												)
											}
										/>
									))}
								</View>
							</SheetSection>

							{/* Temps de travail */}
							<SheetSection palette={palette} title='Temps de travail'>
								<View
									style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
									{WORK_TIME_OPTIONS.map((opt) => (
										<ChoiceChip
											key={opt.value}
											palette={palette}
											label={opt.label}
											selected={workingTimes.includes(opt.value)}
											onPress={() =>
												setWorkingTimes((prev) =>
													prev.includes(opt.value) ? [] : [opt.value],
												)
											}
										/>
									))}
								</View>
							</SheetSection>

							{/* Catégories */}
							<SheetSection
								palette={palette}
								title='Métiers'
								trailing={
									values.length > 0 ? (
										<Text style={{ fontSize: 13, color: palette.muted }}>
											{values.length} sélectionné{values.length > 1 ? "s" : ""}
										</Text>
									) : null
								}>
								<View
									style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
									{CATEGORY.map((cat) => (
										<ChoiceChip
											key={cat.id}
											palette={palette}
											label={cat.acronym}
											selected={values.includes(cat.id)}
											onPress={() =>
												setValues((prev) =>
													prev.includes(cat.id)
														? prev.filter((v) => v !== cat.id)
														: [...prev, cat.id],
												)
											}
										/>
									))}
								</View>
							</SheetSection>
						</ActionsheetScrollView>

						{/* Pied : résultats en direct */}
						<View
							style={{
								width: "100%",
								paddingHorizontal: 20,
								paddingTop: 12,
								paddingBottom: 32,
								borderTopWidth: 1,
								borderTopColor: palette.border,
							}}>
							<PrimaryButton
								palette={palette}
								label={seeResultsLabel}
								onPress={handleCloseSheet}
							/>
						</View>
					</ActionsheetContent>
				</KeyboardAvoidingView>
			</Actionsheet>

			{/* === Feuille Recherche === */}
			<Actionsheet
				isOpen={activeSheet === "keywords"}
				onClose={handleCloseSheet}>
				<ActionsheetBackdrop />
				<KeyboardAvoidingView
					behavior={Platform.OS === "ios" ? "padding" : "height"}
					style={{ width: "100%" }}>
					<ActionsheetContent
						style={{
							backgroundColor: palette.cardBackground,
							paddingHorizontal: 0,
						}}>
						<ActionsheetDragIndicatorWrapper>
							<ActionsheetDragIndicator />
						</ActionsheetDragIndicatorWrapper>
						<SheetHeader palette={palette} title='Rechercher' />
						<View
							style={{
								width: "100%",
								paddingHorizontal: 20,
								gap: 20,
								paddingBottom: 32,
							}}>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 10,
									height: 48,
									paddingHorizontal: 14,
									borderRadius: 12,
									backgroundColor: palette.muted20,
								}}>
								<Search size={18} color={palette.muted} />
								<TextInput
									ref={keywordsInputRef}
									placeholder='Intitulé, métier, mot-clé…'
									placeholderTextColor={palette.muted}
									value={keywords}
									onChangeText={onKeywordsChange}
									returnKeyType='search'
									onSubmitEditing={handleCloseSheet}
									autoCorrect={false}
									style={{
										flex: 1,
										fontSize: 16,
										fontFamily: "Inter_400Regular",
										color: palette.text,
									}}
								/>
								{keywords ? (
									<Pressable
										onPress={() => onKeywordsChange("")}
										hitSlop={10}
										accessibilityRole='button'
										accessibilityLabel='Effacer la recherche'>
										<X size={16} color={palette.muted} />
									</Pressable>
								) : null}
							</View>

							{!keywords ? (
								<SheetSection palette={palette} title='Suggestions'>
									<View
										style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
										{KEYWORD_SUGGESTIONS.map((s) => (
											<ChoiceChip
												key={s}
												palette={palette}
												label={s}
												selected={false}
												onPress={() => onKeywordsChange(s)}
											/>
										))}
									</View>
								</SheetSection>
							) : (
								<PrimaryButton
									palette={palette}
									label={seeResultsLabel}
									onPress={handleCloseSheet}
								/>
							)}
						</View>
					</ActionsheetContent>
				</KeyboardAvoidingView>
			</Actionsheet>

			<View
				style={{ flex: 1, width: "100%", backgroundColor: palette.background }}>
				{/* === Barre de recherche + filtres === */}
				<View
					style={{
						paddingHorizontal: 20,
						paddingTop: 12,
						paddingBottom: 8,
						gap: 12,
					}}>
					<View style={{ flexDirection: "row", gap: 8 }}>
						<PressableScale
							onPress={() => handleOpenBottomSheet("keywords")}
							pressedScale={0.98}
							accessibilityRole='search'
							accessibilityLabel={
								keywords ? `Recherche : ${keywords}` : "Rechercher une offre"
							}
							style={{
								flex: 1,
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
								height: 44,
								paddingHorizontal: 14,
								borderRadius: 12,
								backgroundColor: palette.muted20,
							}}>
							<Search size={18} color={palette.muted} />
							<Text
								numberOfLines={1}
								style={{
									flex: 1,
									fontSize: 16,
									color: keywords ? palette.text : palette.muted,
								}}>
								{keywords || "Rechercher une offre"}
							</Text>
						</PressableScale>
						<PressableScale
							onPress={() => handleOpenBottomSheet("values")}
							pressedScale={0.94}
							accessibilityRole='button'
							accessibilityLabel={
								activeFilterCount > 0
									? `Filtres, ${activeFilterCount} actif${activeFilterCount > 1 ? "s" : ""}`
									: "Filtres"
							}
							style={{
								width: 44,
								height: 44,
								borderRadius: 12,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor:
									activeFilterCount > 0 ? palette.tint : palette.muted20,
							}}>
							<SlidersHorizontal
								size={19}
								color={activeFilterCount > 0 ? "#FFFFFF" : palette.text}
							/>
							{activeFilterCount > 0 && (
								<View
									style={{
										position: "absolute",
										top: -4,
										right: -4,
										minWidth: 18,
										height: 18,
										borderRadius: 9,
										paddingHorizontal: 4,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.text,
										borderWidth: 2,
										borderColor: palette.background,
									}}>
									<Text
										style={{
											fontSize: 10,
											lineHeight: 12,
											fontFamily: "Inter_700Bold",
											color: palette.background,
										}}>
										{activeFilterCount}
									</Text>
								</View>
							)}
						</PressableScale>
					</View>

					{/* Critères actifs */}
					{activeChips.length > 0 && (
						<ScrollView
							horizontal
							showsHorizontalScrollIndicator={false}
							contentContainerStyle={{ gap: 8 }}>
							{activeChips.map((chip) => (
								<PressableScale
									key={chip.key}
									onPress={chip.onRemove}
									pressedScale={0.95}
									accessibilityRole='button'
									accessibilityLabel={`Retirer ${chip.label}`}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 6,
										height: 32,
										paddingLeft: 12,
										paddingRight: 10,
										borderRadius: 16,
										backgroundColor: palette.tint20,
									}}>
									{chip.icon && <chip.icon size={13} color={palette.tint} />}
									<Text
										numberOfLines={1}
										style={{
											maxWidth: 180,
											fontSize: 14,
											fontFamily: "Inter_500Medium",
											color: palette.tint,
										}}>
										{chip.label}
									</Text>
									<X size={14} color={palette.tint} />
								</PressableScale>
							))}
						</ScrollView>
					)}

					{!isLoading && (
						<View
							style={{
								flexDirection: "row",
								justifyContent: "space-between",
								alignItems: "center",
							}}>
							<Text
								style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
								{resultsLabel}
								{totalPages > 1 ? ` · page ${page} sur ${totalPages}` : ""}
							</Text>
							{hasActiveCriteria && (
								<Pressable
									onPress={handleResetKeywords}
									hitSlop={10}
									accessibilityRole='button'
									style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
									<Text
										style={{
											fontSize: 13,
											fontFamily: "Inter_500Medium",
											color: palette.tint,
										}}>
										Tout effacer
									</Text>
								</Pressable>
							)}
						</View>
					)}
				</View>

				{/* === Liste === */}
				<ScrollView
					ref={scrollRef}
					showsVerticalScrollIndicator={false}
					style={{ flex: 1, width: "100%" }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 4,
						paddingBottom: totalPages > 1 ? paginationHeight + 16 : 32,
					}}
					refreshControl={
						<RefreshControl
							refreshing={refreshing}
							onRefresh={onRefresh}
							tintColor={palette.tint}
						/>
					}>
					{header}
					{isLoading ? (
						<View style={{ gap: 12 }}>
							{[1, 2, 3, 4].map((i) => (
								<JobCardSkeleton key={i} />
							))}
						</View>
					) : !jobs.length ? (
						<Animated.View
							entering={FadeIn.duration(200)}
							style={{
								alignItems: "center",
								paddingTop: 72,
								paddingHorizontal: 24,
								gap: 12,
							}}>
							<View
								style={{
									width: 56,
									height: 56,
									borderRadius: 16,
									backgroundColor: palette.muted20,
									alignItems: "center",
									justifyContent: "center",
								}}>
								<SearchX size={26} color={palette.muted} />
							</View>
							<Text
								style={{
									fontSize: 20,
									lineHeight: 24,
									letterSpacing: -0.2,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								Aucune offre trouvée
							</Text>
							<Text
								style={{
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								{hasActiveCriteria
									? "Élargissez la distance ou retirez quelques filtres."
									: isLastMinute
										? "Aucune mission Last Minute pour le moment. Revenez bientôt."
										: "Aucune offre publiée pour le moment."}
							</Text>
							{hasActiveCriteria && (
								<PressableScale
									onPress={handleResetKeywords}
									accessibilityRole='button'
									style={{
										marginTop: 8,
										height: 44,
										paddingHorizontal: 20,
										borderRadius: 12,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.tint20,
									}}>
									<Text
										style={{
											fontSize: 15,
											fontFamily: "Inter_600SemiBold",
											color: palette.tint,
										}}>
										Effacer les filtres
									</Text>
								</PressableScale>
							)}
						</Animated.View>
					) : (
						<Animated.View entering={FadeIn.duration(200)} style={{ gap: 7 }}>
							{jobs.map((job) => (
								<JobCard
									key={job?.id}
									id={job?.id}
									title={job?.title}
									category={job?.category}
									company_id={job?.company_id}
									city={job?.city}
									postcode={job?.postcode}
									department={job?.department_code}
									logo={job?.companies?.logo_url}
									company_name={job?.companies?.name}
									subscription_plan={job?.companies?.subscription_status}
									contract_type={job?.contract_type}
									working_time={job?.work_time}
									salary_hourly={job?.salary_hourly}
									salary_amount={job?.salary_amount}
									salary_min={job?.salary_min}
									salary_max={job?.salary_max}
									salary_type={job?.salary_type}
									salary_monthly_fixed={job?.salary_monthly_fixed}
									salary_monthly_min={job?.salary_monthly_min}
									salary_monthly_max={job?.salary_monthly_max}
									salary_annual_fixed={job?.salary_annual_fixed}
									salary_annual_min={job?.salary_annual_min}
									salary_annual_max={job?.salary_annual_max}
									isLastMinute={job?.isLastMinute}
									vacations={job?.vacations}
									date_mode={job?.date_mode}
									start_date_asap={job?.start_date_asap}
									start_date={job?.start_date}
									end_date={job?.end_date}
									sponsorship_date={job?.sponsorship_date}
								/>
							))}
						</Animated.View>
					)}
				</ScrollView>

				{/* === Pagination === */}
				{totalPages > 1 && (
					<View
						style={{
							position: "absolute",
							left: 0,
							right: 0,
							bottom: 0,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							paddingHorizontal: 20,
							paddingTop: 12,
							paddingBottom: bottomInset ? 32 : 16,
							backgroundColor: palette.background,
							borderTopWidth: 1,
							borderTopColor: palette.border,
						}}>
						{[
							{
								key: "prev",
								icon: ChevronLeft,
								onPress: handlePrev,
								disabled: page === 1,
								label: "Page précédente",
							},
							null,
							{
								key: "next",
								icon: ChevronRight,
								onPress: handleNext,
								disabled: page >= totalPages,
								label: "Page suivante",
							},
						].map((btn) =>
							btn ? (
								<PressableScale
									key={btn.key}
									onPress={btn.onPress}
									disabled={btn.disabled}
									pressedScale={0.92}
									accessibilityRole='button'
									accessibilityLabel={btn.label}
									accessibilityState={{ disabled: btn.disabled }}
									style={{
										width: 44,
										height: 44,
										borderRadius: 22,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette.muted20,
										opacity: btn.disabled ? 0.4 : 1,
									}}>
									<btn.icon size={20} color={palette.text} />
								</PressableScale>
							) : (
								<Text
									key='label'
									style={{
										fontSize: 15,
										fontFamily: "Inter_600SemiBold",
										color: palette.text,
									}}>
									Page {page}
									<Text
										style={{
											color: palette.muted,
											fontFamily: "Inter_400Regular",
										}}>
										{" "}
										sur {totalPages}
									</Text>
								</Text>
							),
						)}
					</View>
				)}
			</View>
		</>
	);
}
