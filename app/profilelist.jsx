import React, { useState, useCallback, useRef, useMemo } from "react";
import {
	SectionList,
	Pressable,
	RefreshControl,
	View,
	TextInput,
	Image,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { PrimaryButton } from "@/components/FormKit";
import { Skeleton } from "@/components/HomeSection";

import {
	ChevronRight,
	QrCode,
	Search,
	SearchX,
	Users,
	X,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { CNAPS_CARDS } from "@/constants/cnapscards";
import { CATEGORY } from "@/constants/categories";
import { JOB_REQUIREMENTS } from "@/constants/jobrequirements";

// Charge tout d'un coup pour pouvoir trier/grouper côté client
const ITEMS_PER_PAGE = 500;

// Normalise une lettre (enlève accents) pour le classement
const normalize = (str) =>
	(str || "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toUpperCase();

/**
 * Calcule les métiers accessibles pour un profil à partir de ses documents vérifiés.
 * Logique identique à SuggestedJobs.jsx.
 */
const getEligibleJobs = (profileData) => {
	const now = new Date();

	const cnapsSet = new Set(
		(profileData?.user_cnaps_cards ?? [])
			.filter(
				(c) =>
					c.status === "verified" &&
					(!c.expires_at || new Date(c.expires_at) > now),
			)
			.map(
				(c) =>
					CNAPS_CARDS[c.type?.toLowerCase()]?.acronym ??
					c.type?.toUpperCase(),
			)
			.filter(Boolean),
	);

	const diplomasSet = new Set(
		(profileData?.user_diplomas ?? [])
			.filter((d) => d.status === "verified")
			.map((d) => d.type?.toUpperCase())
			.filter(Boolean),
	);

	const certsSet = new Set(
		(profileData?.user_certifications ?? [])
			.filter((c) => c.status === "verified")
			.map((c) => c.type?.toUpperCase())
			.filter(Boolean),
	);

	return Object.entries(JOB_REQUIREMENTS)
		.filter(([, req]) => {
			const hasCnaps =
				req.cnaps.length === 0 ||
				req.cnaps.every((c) => cnapsSet.has(c));
			const hasDiploma =
				req.diplomas.length === 0 ||
				req.diplomas.some((d) => diplomasSet.has(d));
			return hasCnaps && hasDiploma;
		})
		.map(([key]) => CATEGORY.find((c) => c.id === key))
		.filter(Boolean);
};

// Nombre maximum de pastilles métier affichées sur une ligne
const MAX_JOB_PILLS = 3;
const AVATAR_SIZE = 44;
const ROW_INSET = 20 + AVATAR_SIZE + 12;

/** Avatar rond : photo, sinon initiales sur fond violet clair. */
const ContactAvatar = ({ palette, uri, initials }) => (
	<View
		style={{
			width: AVATAR_SIZE,
			height: AVATAR_SIZE,
			borderRadius: AVATAR_SIZE / 2,
			overflow: "hidden",
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: palette.tint20,
		}}>
		{uri ? (
			<Image
				source={{ uri }}
				style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}
				accessibilityIgnoresInvertColors
			/>
		) : (
			<Text
				style={{
					fontSize: 16,
					fontFamily: "Inter_600SemiBold",
					color: palette.tint,
				}}>
				{initials || "?"}
			</Text>
		)}
	</View>
);

/** Pastille d'un métier accessible (acronyme). */
const JobPill = ({ palette, label, muted }) => (
	<View
		style={{
			paddingHorizontal: 7,
			height: 20,
			borderRadius: 10,
			justifyContent: "center",
			backgroundColor: muted ? palette.muted20 : palette.tint20,
		}}>
		<Text
			style={{
				fontSize: 11,
				lineHeight: 14,
				letterSpacing: 0.2,
				fontFamily: "Inter_600SemiBold",
				color: muted ? palette.muted : palette.tint,
			}}>
			{label}
		</Text>
	</View>
);

/** Champ de recherche façon iOS. */
const SearchField = ({ palette, value, onChangeText }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 8,
			height: 40,
			paddingHorizontal: 10,
			borderRadius: 10,
			backgroundColor: palette.muted20,
		}}>
		<Search size={17} color={palette.muted} />
		<TextInput
			value={value}
			onChangeText={onChangeText}
			placeholder='Rechercher un contact'
			placeholderTextColor={palette.muted}
			autoCorrect={false}
			autoCapitalize='none'
			returnKeyType='search'
			clearButtonMode='never'
			accessibilityLabel='Rechercher un contact'
			style={{
				flex: 1,
				paddingVertical: 0,
				fontSize: 16,
				fontFamily: "Inter_400Regular",
				color: palette.text,
			}}
		/>
		{value.length > 0 && (
			<Pressable
				onPress={() => onChangeText("")}
				hitSlop={12}
				accessibilityRole='button'
				accessibilityLabel='Effacer la recherche'
				style={({ pressed }) => ({
					width: 18,
					height: 18,
					borderRadius: 9,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: palette.muted50,
					opacity: pressed ? 0.6 : 1,
				})}>
				<X size={11} color={palette.cardBackground} strokeWidth={3} />
			</Pressable>
		)}
	</View>
);

/** Squelette de la liste pendant le premier chargement. */
const ContactsSkeleton = ({ palette }) => (
	<View
		style={{
			flex: 1,
			backgroundColor: palette.background,
			paddingTop: 12,
		}}>
		<View style={{ paddingHorizontal: 20, marginBottom: 20 }}>
			<Skeleton width='100%' height={40} radius={10} />
		</View>
		{Array.from({ length: 7 }).map((_, i) => (
			<View
				key={i}
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					paddingHorizontal: 20,
					paddingVertical: 10,
				}}>
				<Skeleton
					width={AVATAR_SIZE}
					height={AVATAR_SIZE}
					radius={AVATAR_SIZE / 2}
				/>
				<View style={{ flex: 1, gap: 8 }}>
					<Skeleton width='55%' height={15} />
					<Skeleton width='30%' height={12} />
				</View>
			</View>
		))}
	</View>
);

const ProfileListScreen = () => {
	const sectionListRef = useRef(null);
	const router = useRouter();
	const { user } = useAuth();
	const { getAll } = useDataContext();
	const { isDark } = useTheme();

	const [refreshing, setRefreshing] = useState(false);
	const [isLoading, setIsLoading] = useState(false);
	const [profileList, setProfileList] = useState([]);

	const loadData = useCallback(async () => {
		setIsLoading(true);
		try {
			// 1. Récupérer la liste des profils scannés
			const { data: listData } = await getAll(
				"profilelist",
				"*, profiles(id, firstname, lastname, avatar_url)",
				`&company_id=eq.${user.id}`,
				1,
				ITEMS_PER_PAGE,
				"created_at.desc",
			);
			const entries = listData || [];

			if (entries.length === 0) {
				setProfileList([]);
				return;
			}

			// 2. Récupérer les documents de tous les profils en parallèle
			const userIds = entries.map((e) => e.profiles?.id).filter(Boolean);
			const inFilter = `(${userIds.join(",")})`;

			const [cnapsRes, diplomasRes, certsRes] = await Promise.all([
				getAll(
					"user_cnaps_cards",
					"user_id,type,status,expires_at",
					`&user_id=in.${inFilter}`,
					1,
					1000,
				),
				getAll(
					"user_diplomas",
					"user_id,type,status",
					`&user_id=in.${inFilter}`,
					1,
					1000,
				),
				getAll(
					"user_certifications",
					"user_id,type,status",
					`&user_id=in.${inFilter}`,
					1,
					1000,
				),
			]);

			// 3. Indexer par user_id pour récupération O(1)
			const cnapsMap = {};
			const diplomasMap = {};
			const certsMap = {};
			(cnapsRes.data || []).forEach((r) => {
				if (!cnapsMap[r.user_id]) cnapsMap[r.user_id] = [];
				cnapsMap[r.user_id].push(r);
			});
			(diplomasRes.data || []).forEach((r) => {
				if (!diplomasMap[r.user_id]) diplomasMap[r.user_id] = [];
				diplomasMap[r.user_id].push(r);
			});
			(certsRes.data || []).forEach((r) => {
				if (!certsMap[r.user_id]) certsMap[r.user_id] = [];
				certsMap[r.user_id].push(r);
			});

			// 4. Enrichir chaque entrée avec ses documents
			const enriched = entries.map((e) => {
				const uid = e.profiles?.id;
				return {
					...e,
					profiles: {
						...e.profiles,
						user_cnaps_cards: cnapsMap[uid] ?? [],
						user_diplomas: diplomasMap[uid] ?? [],
						user_certifications: certsMap[uid] ?? [],
					},
				};
			});

			setProfileList(enriched);
		} finally {
			setIsLoading(false);
		}
	}, [user.id]);

	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		await loadData();
		setRefreshing(false);
	}, [loadData]);

	useFocusEffect(
		useCallback(() => {
			loadData();
		}, [loadData]),
	);

	// Tri + groupement par première lettre du lastname
	const { sections, letters } = useMemo(() => {
		const sorted = [...profileList].sort((a, b) => {
			const la = normalize(a.profiles?.lastname);
			const lb = normalize(b.profiles?.lastname);
			if (la < lb) return -1;
			if (la > lb) return 1;
			return normalize(a.profiles?.firstname) <
				normalize(b.profiles?.firstname)
				? -1
				: 1;
		});

		const grouped = {};
		sorted.forEach((pro) => {
			const letter = normalize(pro.profiles?.lastname)?.[0] || "#";
			if (!grouped[letter]) grouped[letter] = [];
			grouped[letter].push(pro);
		});

		const letters = Object.keys(grouped).sort();
		const sections = letters.map((letter) => ({
			title: letter,
			data: grouped[letter],
		}));

		return { sections, letters };
	}, [profileList]);

	const palette = isDark ? Colors.dark : Colors.light;
	const insets = useSafeAreaInsets();
	const [query, setQuery] = useState("");

	// Filtre local par nom/prénom (sans accents), appliqué aux sections triées
	const { visibleSections, visibleLetters } = useMemo(() => {
		const q = normalize(query.trim());
		if (!q) return { visibleSections: sections, visibleLetters: letters };
		const filtered = sections
			.map((s) => ({
				...s,
				data: s.data.filter((pro) => {
					const full = normalize(
						`${pro.profiles?.firstname || ""} ${pro.profiles?.lastname || ""}`,
					);
					const reversed = normalize(
						`${pro.profiles?.lastname || ""} ${pro.profiles?.firstname || ""}`,
					);
					return full.includes(q) || reversed.includes(q);
				}),
			}))
			.filter((s) => s.data.length > 0);
		return {
			visibleSections: filtered,
			visibleLetters: filtered.map((s) => s.title),
		};
	}, [sections, letters, query]);

	const renderItem = ({ item: pro, index, section }) => {
		const isLast = index === section.data.length - 1;
		const firstname = pro.profiles?.firstname || "";
		const lastname = pro.profiles?.lastname || "";
		const initials = [firstname[0], lastname[0]]
			.filter(Boolean)
			.join("")
			.toUpperCase();
		const eligibleJobs = getEligibleJobs(pro.profiles);
		const shownJobs = eligibleJobs.slice(0, MAX_JOB_PILLS);
		const extraJobs = eligibleJobs.length - shownJobs.length;
		const fullName =
			[firstname, lastname].filter(Boolean).join(" ") || "Sans nom";

		return (
			<Pressable
				onPress={() =>
					router.push({
						pathname: "/profile",
						params: { profile_id: pro.candidate_id },
					})
				}
				accessibilityRole='button'
				accessibilityLabel={`${fullName}, ${
					eligibleJobs.length
						? `métiers : ${eligibleJobs.map((j) => j.acronym).join(", ")}`
						: "aucun métier qualifié"
				}`}
				accessibilityHint='Ouvre le profil du candidat'
				style={({ pressed }) => ({
					backgroundColor: pressed
						? palette.muted20
						: palette.background,
				})}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 64,
						paddingLeft: 20,
						paddingRight: profileList.length >= 10 ? 28 : 16,
						paddingVertical: 10,
					}}>
					<ContactAvatar
						palette={palette}
						uri={pro.profiles?.avatar_url}
						initials={initials}
					/>

					<View style={{ flex: 1, gap: 5 }}>
						{/* Prénom puis Nom en gras, comme l'app Contacts */}
						<Text
							numberOfLines={1}
							style={{
								fontSize: 17,
								lineHeight: 22,
								color: palette.text,
							}}>
							{firstname ? `${firstname} ` : ""}
							<Text
								style={{
									fontSize: 17,
									fontFamily: "Inter_600SemiBold",
									color: palette.text,
								}}>
								{lastname || (!firstname ? "Sans nom" : "")}
							</Text>
						</Text>
						{eligibleJobs.length > 0 ? (
							<View style={{ flexDirection: "row", gap: 5 }}>
								{shownJobs.map((job) => (
									<JobPill
										key={job.id}
										palette={palette}
										label={job.acronym}
									/>
								))}
								{extraJobs > 0 && (
									<JobPill
										palette={palette}
										label={`+${extraJobs}`}
										muted
									/>
								)}
							</View>
						) : (
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									color: palette.muted,
								}}>
								Aucun métier qualifié
							</Text>
						)}
					</View>

					<ChevronRight size={18} color={palette.muted50} />
				</View>

				{/* Séparateur aligné sur le texte (sauf dernier de la section) */}
				{!isLast && (
					<View
						style={{
							height: 1,
							marginLeft: ROW_INSET,
							backgroundColor: palette.border,
						}}
					/>
				)}
			</Pressable>
		);
	};

	const renderSectionHeader = ({ section }) => (
		<View
			accessibilityRole='header'
			style={{
				backgroundColor: palette.background,
				paddingHorizontal: 20,
				paddingTop: 10,
				paddingBottom: 4,
			}}>
			<Text
				style={{
					fontSize: 13,
					lineHeight: 18,
					letterSpacing: 0.2,
					fontFamily: "Inter_600SemiBold",
					color: palette.muted,
				}}>
				{section.title}
			</Text>
		</View>
	);

	const listHeader = (
		<View
			style={{
				paddingHorizontal: 20,
				paddingTop: 12,
				paddingBottom: 8,
				gap: 10,
			}}>
			<SearchField
				palette={palette}
				value={query}
				onChangeText={setQuery}
			/>
			<Text
				style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
				{profileList.length} contact{profileList.length > 1 ? "s" : ""}
				{query.trim()
					? ` · ${visibleSections.reduce((n, s) => n + s.data.length, 0)} résultat${
							visibleSections.reduce(
								(n, s) => n + s.data.length,
								0,
							) > 1
								? "s"
								: ""
						}`
					: ""}
			</Text>
		</View>
	);

	if (isLoading && !refreshing && !profileList.length) {
		return <ContactsSkeleton palette={palette} />;
	}

	// État vide : aucun profil scanné
	if (!profileList.length) {
		return (
			<View
				style={{
					flex: 1,
					alignItems: "center",
					justifyContent: "center",
					paddingHorizontal: 32,
					backgroundColor: palette.background,
				}}>
				<View
					style={{
						width: 72,
						height: 72,
						borderRadius: 36,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: palette.tint20,
					}}>
					<Users size={32} color={palette.tint} />
				</View>
				<Text
					style={{
						marginTop: 16,
						fontSize: 22,
						lineHeight: 28,
						letterSpacing: -0.3,
						fontFamily: "Inter_700Bold",
						color: palette.text,
						textAlign: "center",
					}}>
					Aucun contact
				</Text>
				<Text
					style={{
						marginTop: 6,
						fontSize: 15,
						lineHeight: 21,
						color: palette.muted,
						textAlign: "center",
					}}>
					Scannez le QR code d'un candidat pour l'ajouter à votre
					répertoire.
				</Text>
				<PrimaryButton
					palette={palette}
					label='Scanner un profil'
					onPress={() => router.push("/scanner")}
					style={{ marginTop: 24, alignSelf: "stretch" }}
				/>
			</View>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<SectionList
				ref={sectionListRef}
				sections={visibleSections}
				keyExtractor={(item) => item.id}
				renderItem={renderItem}
				renderSectionHeader={renderSectionHeader}
				ListHeaderComponent={listHeader}
				ListEmptyComponent={
					<View
						style={{
							alignItems: "center",
							paddingTop: 48,
							paddingHorizontal: 32,
							gap: 8,
						}}>
						<SearchX size={32} color={palette.muted} />
						<Text
							style={{
								fontSize: 17,
								fontFamily: "Inter_600SemiBold",
								color: palette.text,
								textAlign: "center",
							}}>
							Aucun résultat
						</Text>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: palette.muted,
								textAlign: "center",
							}}>
							Aucun contact ne correspond à « {query.trim()} ».
						</Text>
					</View>
				}
				stickySectionHeadersEnabled
				keyboardShouldPersistTaps='handled'
				keyboardDismissMode='on-drag'
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						tintColor={palette.muted}
					/>
				}
				contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
			/>

			{/* Index alphabétique latéral — masqué si moins de 10 contacts */}
			{profileList.length >= 10 && visibleLetters.length > 1 && (
				<View
					style={{
						position: "absolute",
						right: 2,
						top: 60,
						bottom: 96 + insets.bottom,
						justifyContent: "center",
						alignItems: "center",
					}}>
					{visibleLetters.map((letter, i) => (
						<Pressable
							key={letter}
							hitSlop={{ top: 2, bottom: 2, left: 12, right: 6 }}
							accessibilityRole='button'
							accessibilityLabel={`Aller à la lettre ${letter}`}
							onPress={() => {
								sectionListRef.current?.scrollToLocation({
									sectionIndex: i,
									itemIndex: 0,
									animated: true,
									viewOffset: 0,
								});
							}}
							style={{ paddingHorizontal: 6 }}>
							<Text
								style={{
									fontSize: 11,
									lineHeight: 15,
									fontFamily: "Inter_600SemiBold",
									color: palette.tint,
								}}>
								{letter}
							</Text>
						</Pressable>
					))}
				</View>
			)}

			{/* Bouton flottant Scanner */}
			<PressableScale
				onPress={() => router.push("/scanner")}
				accessibilityRole='button'
				accessibilityLabel='Scanner un profil'
				style={{
					position: "absolute",
					right: 20,
					bottom: Math.max(insets.bottom, 16) + 8,
					height: 52,
					paddingHorizontal: 20,
					borderRadius: 26,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					backgroundColor: palette.tint,
					shadowColor: "#000000",
					shadowOffset: { width: 0, height: 4 },
					shadowOpacity: 0.18,
					shadowRadius: 12,
					elevation: 6,
				}}>
				<QrCode size={20} color='#FFFFFF' />
				<Text
					style={{
						fontSize: 17,
						fontFamily: "Inter_600SemiBold",
						color: "#FFFFFF",
					}}>
					Scanner
				</Text>
			</PressableScale>
		</View>
	);
};

export default ProfileListScreen;
