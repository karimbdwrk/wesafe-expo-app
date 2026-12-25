import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLocalSearchParams, useFocusEffect, Stack } from "expo-router";
import {
	View,
	ScrollView,
	Pressable as RNPressable,
	Image as RNImage,
	Linking,
} from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { Skeleton } from "@/components/HomeSection";
import {
	User,
	Mail,
	Phone,
	MapPin,
	Calendar,
	Briefcase,
	Award,
	FileText,
	CheckCircle,
	UserPlus,
	UserCheck,
	IdCard,
	MessageSquare,
	MessageCircle,
	Shield,
	ShieldCheck,
	GraduationCap,
	Clock,
	XCircle,
	Globe,
	Car,
	Ruler,
	ChevronRight,
} from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { canUseDirectory } from "@/utils/companyPlan";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { CNAPS_CARDS } from "@/constants/cnapscards";
import { DIPLOMAS } from "@/constants/diplomas";
import { CERTIFICATIONS } from "@/constants/certifications";
import { JOB_REQUIREMENTS } from "@/constants/jobrequirements";
import { getJobDocumentChecklist } from "@/utils/jobDocuments";
import { HOBO_EMPLOYER_NOTE, hoboInfo, isHoboCertification } from "@/utils/hobo";

/** Titre de groupe en petites capitales, au-dessus d'une liste groupée. */
const GroupLabel = ({ palette, children }) => (
	<Text
		accessibilityRole='header'
		style={{
			fontSize: 13,
			lineHeight: 18,
			letterSpacing: 0.2,
			fontFamily: "Inter_600SemiBold",
			color: palette.muted,
			textTransform: "uppercase",
			marginLeft: 4,
			marginBottom: 8,
		}}>
		{children}
	</Text>
);

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

/** Pastille d'icône carrée, à gauche d'une ligne. */
const IconTile = ({ palette, icon: IconCmp, accent = "tint" }) => (
	<View
		style={{
			width: 32,
			height: 32,
			borderRadius: 8,
			backgroundColor: palette[`${accent}20`],
			alignItems: "center",
			justifyContent: "center",
		}}>
		<IconCmp size={17} color={palette[accent]} />
	</View>
);

/** Statut d'un document : libellé, couleur sémantique et icône. */
const docStatus = (status, expired) => {
	if (expired) return { label: "Expiré", accent: "danger", icon: XCircle };
	if (status === "missing")
		return { label: "Manquant", accent: "danger", icon: XCircle };
	// Document envoyé mais périmé / SST sans date (getJobDocumentChecklist)
	if (status === "expired")
		return { label: "Expiré", accent: "danger", icon: XCircle };
	if (status === "undated")
		return { label: "Date manquante", accent: "warning", icon: Clock };
	if (status === "declared")
		return { label: "Déclaré", accent: "info", icon: CheckCircle };
	if (status === "verified")
		return { label: "Vérifié", accent: "success", icon: CheckCircle };
	if (status === "pending")
		return { label: "En attente", accent: "warning", icon: Clock };
	if (status === "rejected")
		return { label: "Rejeté", accent: "danger", icon: XCircle };
	return null;
};

const StatusChip = ({ palette, status, expired }) => {
	const s = docStatus(status, expired);
	if (!s) {
		return (
			<Text
				style={{ fontSize: 13, lineHeight: 18, color: palette.muted }}>
				Non fourni
			</Text>
		);
	}
	const IconCmp = s.icon;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 4,
				paddingHorizontal: 8,
				paddingVertical: 3,
				borderRadius: 999,
				backgroundColor: palette[`${s.accent}20`],
			}}>
			<IconCmp size={12} color={palette[s.accent]} />
			<Text
				style={{
					fontSize: 12,
					lineHeight: 16,
					fontFamily: "Inter_600SemiBold",
					color: palette[s.accent],
				}}>
				{s.label}
			</Text>
		</View>
	);
};

/**
 * Ligne de liste groupée : pastille d'icône, libellé, valeur, élément à droite.
 * Surlignée au toucher quand elle est cliquable.
 */
const Row = ({
	palette,
	icon,
	accent,
	label,
	value,
	valueTone,
	trailing,
	onPress,
	last,
	multiline,
}) => {
	const content = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingHorizontal: 16,
				paddingVertical: 12,
			}}>
			{icon && <IconTile palette={palette} icon={icon} accent={accent} />}
			<View style={{ flex: 1, gap: 1 }}>
				<Text
					numberOfLines={multiline ? undefined : 1}
					style={{
						fontSize: 16,
						lineHeight: 21,
						fontFamily: "Inter_500Medium",
						color: palette.text,
					}}>
					{label}
				</Text>
				{value ? (
					<Text
						numberOfLines={multiline ? undefined : 1}
						style={{
							fontSize: 13,
							lineHeight: 18,
							color: valueTone
								? palette[valueTone]
								: palette.muted,
						}}>
						{value}
					</Text>
				) : null}
			</View>
			{trailing}
			{onPress && <ChevronRight size={18} color={palette.muted} />}
		</View>
	);
	return (
		<View>
			{onPress ? (
				<RNPressable
					onPress={onPress}
					accessibilityRole='button'
					accessibilityLabel={[label, value]
						.filter(Boolean)
						.join(", ")}
					style={({ pressed }) => ({
						backgroundColor: pressed
							? palette.muted20
							: "transparent",
					})}>
					{content}
				</RNPressable>
			) : (
				content
			)}
			{!last && (
				<View
					style={{
						height: 1,
						marginLeft: icon ? 60 : 16,
						backgroundColor: palette.border,
					}}
				/>
			)}
		</View>
	);
};

/** Bouton d'action rapide sous l'en-tête (comme la fiche Contacts d'iOS). */
const QuickAction = ({ palette, icon: IconCmp, label, onPress, disabled }) => (
	<PressableScale
		onPress={onPress}
		disabled={disabled}
		accessibilityRole='button'
		accessibilityLabel={label}
		accessibilityState={{ disabled }}
		style={{
			flex: 1,
			height: 64,
			borderRadius: 12,
			backgroundColor: palette.cardBackground,
			borderWidth: 1,
			borderColor: palette.border,
			alignItems: "center",
			justifyContent: "center",
			gap: 4,
			opacity: disabled ? 0.4 : 1,
		}}>
		<IconCmp size={20} color={palette.tint} />
		<Text
			numberOfLines={1}
			style={{
				fontSize: 12,
				lineHeight: 16,
				fontFamily: "Inter_600SemiBold",
				color: palette.tint,
			}}>
			{label}
		</Text>
	</PressableScale>
);

/** Petite étiquette neutre sous le nom (âge, genre, gabarit…). */
const Tag = ({ palette, icon: IconCmp, label, accent }) => (
	<View
		style={{
			flexDirection: "row",
			alignItems: "center",
			gap: 4,
			paddingHorizontal: 8,
			paddingVertical: 4,
			borderRadius: 6,
			backgroundColor: accent ? palette[`${accent}20`] : palette.muted20,
		}}>
		<IconCmp size={12} color={accent ? palette[accent] : palette.muted} />
		<Text
			style={{
				fontSize: 13,
				lineHeight: 16,
				fontFamily: "Inter_500Medium",
				color: accent ? palette[accent] : palette.text,
			}}>
			{label}
		</Text>
	</View>
);

/** Squelette au format de la fiche pendant le chargement. */
const ProfileSkeleton = ({ palette }) => (
	<View style={{ padding: 20, gap: 24 }}>
		<View style={{ alignItems: "center", gap: 10 }}>
			<Skeleton width={96} height={96} radius={48} />
			<Skeleton width={180} height={24} />
			<Skeleton width={120} height={14} />
		</View>
		<View style={{ flexDirection: "row", gap: 8 }}>
			{[0, 1, 2, 3].map((i) => (
				<Skeleton key={i} width='23%' height={64} radius={12} />
			))}
		</View>
		<View style={[groupCard(palette), { padding: 16, gap: 14 }]}>
			<Skeleton width='60%' height={16} />
			<Skeleton width='45%' height={16} />
			<Skeleton width='70%' height={16} />
		</View>
	</View>
);

const ProfileScreen = () => {
	const { accessToken, signOut, user, role, userCompany } = useAuth();
	// Répertoire de profils : entreprises Standard+ et Premium (un centre ouvre ce
	// profil depuis une réservation de formation)
	const hasDirectory =
		role === "pro" && canUseDirectory(userCompany?.subscription_status);
	const { getById, getAll, create, remove } = useDataContext();
	const { isDark } = useTheme();
	const { profile_id } = useLocalSearchParams();

	const [profile, setProfile] = useState(null);
	const [isAdded, setIsAdded] = useState(false);
	const [listUUID, setListUUID] = useState(null);
	const [showContactSheet, setShowContactSheet] = useState(false);
	const [certifications, setCertifications] = useState([]);
	const [cnapsCards, setCnapsCards] = useState([]);
	const [diplomas, setDiplomas] = useState([]);
	const [avatarError, setAvatarError] = useState(false);
	const [experiences, setExperiences] = useState([]);

	const loadData = async () => {
		const data = await getById("profiles", profile_id, `*`);
		console.log("data profile :", data);
		setAvatarError(false);
		setProfile(data);

		const [certsResult, cnapsResult, diplomasResult, expResult] =
			await Promise.all([
				getAll(
					"user_certifications",
					"*",
					`&user_id=eq.${profile_id}`,
					1,
					100,
					"created_at.desc",
				),
				getAll(
					"user_cnaps_cards",
					"*",
					`&user_id=eq.${profile_id}`,
					1,
					100,
					"created_at.desc",
				),
				getAll(
					"user_diplomas",
					"*",
					`&user_id=eq.${profile_id}`,
					1,
					100,
					"created_at.desc",
				),
				getAll(
					"experiences",
					"*",
					`&profile_id=eq.${profile_id}`,
					1,
					100,
					"start_date.desc",
				),
			]);

		console.log("certifications :", certsResult.data);
		console.log("cnaps cards :", cnapsResult.data);
		console.log("diplomas :", diplomasResult.data);

		setCertifications(certsResult.data ?? []);
		setCnapsCards(cnapsResult.data ?? []);
		setDiplomas(diplomasResult.data ?? []);
		setExperiences(expResult.data ?? []);
	};

	const loadList = async () => {
		const { data, totalCount } = await getAll(
			"profilelist",
			"*",
			`&candidate_id=eq.${profile_id}&company_id=eq.${user.id}`,
			1,
			1,
			"created_at.desc",
		);
		console.log("total count :", totalCount, data);
		totalCount === 1 && setIsAdded(true);
		totalCount === 1 && setListUUID(data[0].id);
	};

	useFocusEffect(
		useCallback(() => {
			loadData();
			user && profile_id && hasDirectory && loadList();
		}, []),
	);

	useEffect(() => {
		console.log("list profile uuid :", listUUID);
	}, [listUUID]);

	const handleToggle = () => {
		if (isAdded) {
			handleRemove();
		} else {
			handleAdd();
		}
	};

	const handleAdd = async () => {
		console.log("handle add in profile list ok !");
		try {
			const newProfile = await create("profilelist", {
				candidate_id: profile_id,
				company_id: user.id,
			});
			console.warn("new profile in list :", newProfile);
			setIsAdded(true);
			loadList();
		} catch (err) {
			console.error(
				"Error add in profile list:",
				err.response?.data || err.message,
			);
		}
	};

	const handleRemove = async () => {
		console.log("handle add in profile list ok !");
		try {
			const profil = await remove("profilelist", listUUID);
			console.log("remove from list :", profil);
			setIsAdded(false);
			// setListUUID(null);
			loadList();
		} catch (err) {
			console.error(
				"Error remove in profile list:",
				err.response?.data || err.message,
			);
		}
	};

	const cleanPhone = (phone) => (phone || "").replace(/[\s\-().]/g, "");

	const formatPhone = (phone) => {
		if (!phone) return "";
		const digits = phone.trim().replace(/\D/g, "");
		let local;
		if (digits.startsWith("330") && digits.length === 12)
			local = digits.slice(3); // +33(0)6...
		else if (digits.startsWith("33") && digits.length === 11)
			local = digits.slice(2); // +336...
		else if (digits.startsWith("0") && digits.length === 10)
			local = digits.slice(1); // 06...
		else if (digits.length === 9)
			local = digits; // 6... (déjà sans 0)
		else return phone.trim();
		return `+33 ${local[0]} ${local.slice(1, 3)} ${local.slice(3, 5)} ${local.slice(5, 7)} ${local.slice(7, 9)}`;
	};

	const handleCall = () => {
		if (!profile?.phone) return;
		Linking.openURL(`tel:${cleanPhone(profile.phone)}`);
		setShowContactSheet(false);
	};
	const handleSMS = () => {
		if (!profile?.phone) return;
		Linking.openURL(`sms:${cleanPhone(profile.phone)}`);
		setShowContactSheet(false);
	};
	const handleWhatsApp = () => {
		if (!profile?.phone) return;
		// wa.me attend un numéro international sans le +
		const num = cleanPhone(profile.phone).replace(/^\+/, "");
		Linking.openURL(`https://wa.me/${num}`);
		setShowContactSheet(false);
	};
	const handleEmail = () => {
		if (!profile?.email) return;
		Linking.openURL(`mailto:${profile.email}`);
		setShowContactSheet(false);
	};

	// ── Helpers
	const formatDate = (d) =>
		d ? new Date(d).toLocaleDateString("fr-FR") : null;
	const calcAge = (b) => {
		if (!b) return null;
		const today = new Date(),
			born = new Date(b);
		let age = today.getFullYear() - born.getFullYear();
		const m = today.getMonth() - born.getMonth();
		if (m < 0 || (m === 0 && today.getDate() < born.getDate())) age--;
		return age;
	};
	const isExpired = (d) => (d ? new Date(d) < new Date() : false);

	// ── Rendu
	const palette = isDark ? Colors.dark : Colors.light;
	const reduceMotion = useReducedMotion();
	const fullName = [profile?.firstname, profile?.lastname]
		.filter(Boolean)
		.join(" ");
	const genderLabel =
		profile?.gender === "male"
			? "Homme"
			: profile?.gender === "female"
				? "Femme"
				: profile?.gender;
	// Documents pro du candidat, au format attendu par utils/jobDocuments.js
	const docs = [
		...cnapsCards.map((d) => ({ ...d, _category: "cnaps" })),
		...diplomas.map((d) => ({ ...d, _category: "diploma" })),
		...certifications.map((d) => ({ ...d, _category: "certification" })),
	];
	const jobChecklist = getJobDocumentChecklist(
		profile?.job_categories,
		docs,
		profile?.driving_licenses,
	);
	// Codes exigés par les métiers, pour ne pas les répéter dans « Autres documents »
	const requiredCodes = new Set();
	for (const jobId of profile?.job_categories || []) {
		const req = JOB_REQUIREMENTS[jobId];
		if (!req) continue;
		for (const a of req.cnaps) {
			const key = Object.keys(CNAPS_CARDS).find(
				(k) => CNAPS_CARDS[k].acronym === a,
			);
			requiredCodes.add(`cnaps:${(key || a).toUpperCase()}`);
		}
		for (const c of req.diplomas) requiredCodes.add(`diploma:${c}`);
		for (const c of req.certifications)
			requiredCodes.add(`certification:${c}`);
	}
	const REF = { cnaps: CNAPS_CARDS, diploma: DIPLOMAS, certification: CERTIFICATIONS };
	const otherDocs = docs
		.filter(
			(d) =>
				d.status !== "rejected" &&
				!requiredCodes.has(`${d._category}:${String(d.type).toUpperCase()}`),
		)
		.map((d) => {
			const ref = REF[d._category]?.[String(d.type).toLowerCase()];
			// H0B0 : formation (jamais « Expiré »), habilitation par l'employeur
			const hobo =
				d._category === "certification" && isHoboCertification(d.type)
					? hoboInfo(d)
					: null;
			if (hobo)
				return {
					...d,
					_hobo: true,
					_label: hobo.title,
					_value: [hobo.training, hobo.recycle, HOBO_EMPLOYER_NOTE]
						.filter(Boolean)
						.join("\n"),
				};
			return {
				...d,
				_label:
					d._category === "cnaps"
						? `Carte CNAPS ${ref?.acronym || d.type}`
						: ref?.acronym || ref?.name || d.type,
			};
		});
	const hasInfo = !!(profile?.languages || profile?.driving_licenses);

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<Stack.Screen
				options={{
					headerShown: true,
					headerTitle: "Profil candidat",
				}}
			/>
			{!profile ? (
				<ProfileSkeleton palette={palette} />
			) : (
				<ScrollView
					style={{ flex: 1 }}
					contentContainerStyle={{
						paddingHorizontal: 20,
						paddingTop: 24,
						paddingBottom: 40,
						gap: 24,
					}}>
					{/* ── En-tête : photo, nom, métier, étiquettes ── */}
					<Animated.View
						entering={
							reduceMotion ? undefined : FadeIn.duration(300)
						}
						style={{ alignItems: "center" }}>
						{profile.avatar_url && !avatarError ? (
							<RNImage
								source={{
									uri: profile.avatar_url,
									cache: "reload",
								}}
								accessibilityLabel={`Photo de ${fullName}`}
								style={{
									width: 96,
									height: 96,
									borderRadius: 48,
								}}
								resizeMode='cover'
								onError={() => {
									console.warn(
										"Avatar load error:",
										profile.avatar_url,
									);
									setAvatarError(true);
								}}
							/>
						) : (
							<View
								style={{
									width: 96,
									height: 96,
									borderRadius: 48,
									backgroundColor: palette.tint20,
									alignItems: "center",
									justifyContent: "center",
								}}>
								<Text
									style={{
										fontSize: 34,
										lineHeight: 40,
										fontFamily: "Inter_600SemiBold",
										color: palette.tint,
									}}>
									{profile.firstname?.[0]}
									{profile.lastname?.[0]}
								</Text>
							</View>
						)}

						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
								marginTop: 14,
							}}>
							<Text
								accessibilityRole='header'
								style={{
									fontSize: 26,
									lineHeight: 31,
									letterSpacing: -0.5,
									fontFamily: "Inter_700Bold",
									color: palette.text,
									textAlign: "center",
								}}>
								{fullName}
							</Text>
							{profile.profile_status === "verified" && (
								<CheckCircle
									size={20}
									color={palette.success}
									accessibilityLabel='Profil vérifié'
								/>
							)}
						</View>
						{profile.category ? (
							<Text
								style={{
									marginTop: 2,
									fontSize: 15,
									lineHeight: 21,
									color: palette.muted,
									textAlign: "center",
								}}>
								{profile.category}
							</Text>
						) : null}

						<View
							style={{
								flexDirection: "row",
								flexWrap: "wrap",
								justifyContent: "center",
								gap: 6,
								marginTop: 12,
							}}>
							{profile.birthday ? (
								<Tag
									palette={palette}
									icon={Calendar}
									label={`${calcAge(profile.birthday)} ans`}
								/>
							) : null}
							{genderLabel ? (
								<Tag
									palette={palette}
									icon={User}
									label={genderLabel}
								/>
							) : null}
							{profile.height || profile.weight ? (
								<Tag
									palette={palette}
									icon={Ruler}
									label={[
										profile.height &&
											`${profile.height} cm`,
										profile.weight &&
											`${profile.weight} kg`,
									]
										.filter(Boolean)
										.join(" · ")}
								/>
							) : null}
							{profile.former_soldier === true ? (
								<Tag
									palette={palette}
									icon={Shield}
									label='Ancien militaire'
									accent='success'
								/>
							) : null}
						</View>
					</Animated.View>

					{/* ── Actions rapides ── */}
					<View style={{ flexDirection: "row", gap: 8 }}>
						<QuickAction
							palette={palette}
							icon={Phone}
							label='Appeler'
							onPress={handleCall}
							disabled={!profile.phone}
						/>
						<QuickAction
							palette={palette}
							icon={MessageSquare}
							label='SMS'
							onPress={handleSMS}
							disabled={!profile.phone}
						/>
						<QuickAction
							palette={palette}
							icon={MessageCircle}
							label='WhatsApp'
							onPress={handleWhatsApp}
							disabled={!profile.phone}
						/>
						<QuickAction
							palette={palette}
							icon={Mail}
							label='E-mail'
							onPress={handleEmail}
							disabled={!profile.email}
						/>
					</View>

					{/* ── Coordonnées + répertoire ── */}
					{profile.phone || profile.email || hasDirectory ? (
					<View>
						<View style={groupCard(palette)}>
							{profile.phone ? (
								<Row
									palette={palette}
									icon={Phone}
									label='Téléphone'
									value={formatPhone(profile.phone)}
									onPress={handleCall}
									last={!hasDirectory && !profile.email}
								/>
							) : null}
							{profile.email ? (
								<Row
									palette={palette}
									icon={Mail}
									label='E-mail'
									value={profile.email}
									onPress={handleEmail}
									last={!hasDirectory}
								/>
							) : null}
							{hasDirectory ? (
							<Row
								palette={palette}
								icon={isAdded ? UserCheck : UserPlus}
								accent={isAdded ? "success" : "tint"}
								label={
									isAdded
										? "Dans votre répertoire"
										: "Ajouter au répertoire"
								}
								value={
									isAdded
										? "Touchez pour le retirer"
										: "Retrouvez ce profil dans votre répertoire"
								}
								onPress={handleToggle}
								last
							/>
							) : null}
						</View>
					</View>
					) : null}

					{/* ── Informations ── */}
					{hasInfo && (
						<View>
							<GroupLabel palette={palette}>
								Informations
							</GroupLabel>
							<View style={groupCard(palette)}>
								{profile.languages ? (
									<Row
										palette={palette}
										icon={Globe}
										accent='info'
										label='Langues'
										value={profile.languages}
										multiline
										last={!profile.driving_licenses}
									/>
								) : null}
								{profile.driving_licenses ? (
									<Row
										palette={palette}
										icon={Car}
										accent='info'
										label='Permis de conduire'
										value={profile.driving_licenses}
										multiline
										last
									/>
								) : null}
							</View>
						</View>
					)}

					{/* ── Vérifications ── */}
					<View>
						<GroupLabel palette={palette}>Vérifications</GroupLabel>
						<View style={groupCard(palette)}>
							<Row
								palette={palette}
								icon={IdCard}
								accent='info'
								label="Pièce d'identité"
								trailing={
									<StatusChip
										palette={palette}
										status={profile.id_verification_status}
									/>
								}
							/>
							<Row
								palette={palette}
								icon={FileText}
								accent='info'
								label='Sécurité sociale'
								trailing={
									<StatusChip
										palette={palette}
										status={
											profile.social_security_verification_status
										}
									/>
								}
								last
							/>
						</View>
					</View>

					{/* ── Métiers : documents attendus et leur état ── */}
					<View>
						<GroupLabel palette={palette}>
							{jobChecklist.length > 1 ? "Métiers" : "Métier"}
						</GroupLabel>
						{jobChecklist.length === 0 ? (
							<View style={groupCard(palette)}>
								<Row
									palette={palette}
									icon={Briefcase}
									accent='info'
									label={
										profile.is_beginner
											? "Débute dans la sécurité"
											: "Aucun métier renseigné"
									}
									value={
										profile.is_beginner
											? "Pas encore de document professionnel"
											: null
									}
									last
								/>
							</View>
						) : (
							<View style={{ gap: 12 }}>
								{jobChecklist.map((job) => (
									<View key={job.id} style={groupCard(palette)}>
										<Row
											palette={palette}
											icon={Briefcase}
											accent='tint'
											label={job.name || job.label}
											value={job.name ? job.label : null}
											last={job.items.length === 0}
										/>
										{job.items.map((item, i) => (
											<Row
												key={item.key}
												palette={palette}
												label={item.label}
												value={item.note}
												valueTone={
													item.state === "expired"
														? "danger"
														: item.state === "undated"
															? "warning"
															: null
												}
												multiline
												trailing={
													<StatusChip
														palette={palette}
														status={
															item.state === "ok"
																? "verified"
																: item.state
														}
													/>
												}
												last={i === job.items.length - 1}
											/>
										))}
									</View>
								))}
							</View>
						)}
					</View>

					{/* ── Autres documents envoyés (hors exigences des métiers) ── */}
					{otherDocs.length > 0 && (
						<View>
							<GroupLabel palette={palette}>
								Autres documents
							</GroupLabel>
							<View style={groupCard(palette)}>
								{otherDocs.map((d, i) => (
									<Row
										key={d.id}
										palette={palette}
										icon={
											d._category === "cnaps"
												? ShieldCheck
												: d._category === "diploma"
													? GraduationCap
													: Award
										}
										accent='tint'
										label={d._label}
										value={d._value}
										multiline={!!d._value}
										trailing={
											<StatusChip
												palette={palette}
												status={d.status}
												expired={!d._hobo && isExpired(d.expires_at)}
											/>
										}
										last={i === otherDocs.length - 1}
									/>
								))}
							</View>
						</View>
					)}

					{/* ── Expériences ── */}
					{experiences.length > 0 && (
						<View>
							<GroupLabel palette={palette}>
								Expériences
							</GroupLabel>
							<View style={groupCard(palette)}>
								{experiences.map((exp, i) => (
									<View key={exp.id}>
										<View
											style={{
												flexDirection: "row",
												gap: 12,
												paddingHorizontal: 16,
												paddingVertical: 12,
											}}>
											<IconTile
												palette={palette}
												icon={Briefcase}
												accent='warning'
											/>
											<View style={{ flex: 1, gap: 2 }}>
												<Text
													style={{
														fontSize: 16,
														lineHeight: 21,
														fontFamily:
															"Inter_600SemiBold",
														color: palette.text,
													}}>
													{exp.title}
												</Text>
												{exp.company || exp.location ? (
													<View
														style={{
															flexDirection:
																"row",
															alignItems:
																"center",
															gap: 4,
														}}>
														{exp.location ? (
															<MapPin
																size={12}
																color={
																	palette.muted
																}
															/>
														) : null}
														<Text
															numberOfLines={1}
															style={{
																flex: 1,
																fontSize: 14,
																lineHeight: 19,
																color: palette.text,
															}}>
															{[
																exp.company,
																exp.location,
															]
																.filter(Boolean)
																.join(" · ")}
														</Text>
													</View>
												) : null}
												<Text
													style={{
														fontSize: 13,
														lineHeight: 18,
														color: palette.muted,
													}}>
													{formatDate(exp.start_date)}
													{exp.end_date
														? ` → ${formatDate(exp.end_date)}`
														: " → en cours"}
												</Text>
												{exp.category ? (
													<View
														style={{
															alignSelf:
																"flex-start",
															marginTop: 4,
															paddingHorizontal: 8,
															paddingVertical: 3,
															borderRadius: 6,
															backgroundColor:
																palette.muted20,
														}}>
														<Text
															style={{
																fontSize: 12,
																lineHeight: 16,
																fontFamily:
																	"Inter_500Medium",
																color: palette.text,
															}}>
															{exp.category}
														</Text>
													</View>
												) : null}
												{exp.description ? (
													<Text
														style={{
															marginTop: 4,
															fontSize: 14,
															lineHeight: 20,
															color: palette.muted,
														}}>
														{exp.description}
													</Text>
												) : null}
											</View>
										</View>
										{i < experiences.length - 1 && (
											<View
												style={{
													height: 1,
													marginLeft: 60,
													backgroundColor:
														palette.border,
												}}
											/>
										)}
									</View>
								))}
							</View>
						</View>
					)}
				</ScrollView>
			)}
		</View>
	);
};

export default ProfileScreen;
