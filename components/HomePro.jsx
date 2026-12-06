/**
 * Accueil pro : publication, missions du jour, candidatures à traiter,
 * crédits Last Minute et statistiques.
 */
import { useState, useEffect } from "react";
import { View, Pressable } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useRouter } from "expo-router";
import {
	ChevronRight,
	Plus,
	Calendar,
	MapPin,
	Briefcase,
	CheckCircle,
	Users,
	Zap,
} from "lucide-react-native";
import { Text } from "@/components/ui/text";
import {
	Avatar,
	AvatarFallbackText,
	AvatarImage,
} from "@/components/ui/avatar";
import HomeChartsProMini from "./HomeChartsProMini";
import PressableScale from "@/components/PressableScale";
import {
	SectionHeader,
	SectionEmpty,
	Skeleton,
} from "@/components/HomeSection";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const groupCard = (palette) => ({
	backgroundColor: palette.cardBackground,
	borderRadius: 12,
	borderWidth: 1,
	borderColor: palette.border,
	overflow: "hidden",
});

const relativeDay = (iso) => {
	const d = new Date(iso);
	const days = Math.floor((Date.now() - d.getTime()) / 86400000);
	if (days <= 0) return "Aujourd'hui";
	if (days === 1) return "Hier";
	if (days < 7) return `Il y a ${days} j`;
	return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};

const HomePro = ({ refreshKey = 0 }) => {
	const router = useRouter();
	const { isDark } = useTheme();
	const { user, userCompany } = useAuth();
	const { getAll } = useDataContext();

	const lmCredits = userCompany?.last_minute_credits ?? null;

	const [todayJobs, setTodayJobs] = useState([]);
	const [todayApps, setTodayApps] = useState({});
	const [pendingApps, setPendingApps] = useState([]);
	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		if (!user?.id) return;
		fetchTodayMissions();
	}, [user?.id, refreshKey]);

	const fetchTodayMissions = async () => {
		try {
			const todayStr = new Date().toISOString().slice(0, 10);
			const tomorrowStr = new Date(Date.now() + 86400000)
				.toISOString()
				.slice(0, 10);

			const [{ data: jobs }, { data: apps }, { data: toProcess }] =
				await Promise.all([
					getAll(
						"jobs",
						"id,title,category,city,postcode,isLastMinute,start_date",
						`&company_id=eq.${user.id}&is_archived=eq.false&start_date=gte.${todayStr}&start_date=lt.${tomorrowStr}`,
						1,
						50,
						"start_date.asc",
					),
					getAll(
						"applications",
						"job_id,current_status",
						`&company_id=eq.${user.id}`,
						1,
						1000,
						"created_at.desc",
					),
					getAll(
						"applications",
						"id,job_id,current_status,created_at,profiles(firstname,lastname,avatar_url),jobs(title,isLastMinute)",
						`&company_id=eq.${user.id}&current_status=in.(applied,selected)`,
						1,
						50,
						"created_at.desc",
					),
				]);

			const safeJobs = jobs ?? [];
			const safeApps = apps ?? [];

			// Compter les candidatures par job + savoir si pourvu
			const appMap = {};
			safeApps.forEach((a) => {
				if (!appMap[a.job_id]) appMap[a.job_id] = { count: 0, filled: false };
				appMap[a.job_id].count++;
				if (a.current_status === "contract_signed_pro")
					appMap[a.job_id].filled = true;
			});

			setTodayJobs(safeJobs);
			setTodayApps(appMap);
			setPendingApps(toProcess ?? []);
		} catch (e) {
			console.error("HomePro fetchTodayMissions:", e?.message);
		} finally {
			setLoaded(true);
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const appliedCount = pendingApps.filter(
		(a) => a.current_status === "applied",
	).length;
	const selectedCount = pendingApps.filter(
		(a) => a.current_status === "selected",
	).length;
	const latestApps = pendingApps.slice(0, 3);

	const Chip = ({ label, accent }) => (
		<View
			style={{
				paddingHorizontal: 8,
				paddingVertical: 3,
				borderRadius: 20,
				backgroundColor: palette[`${accent}20`],
			}}>
			<Text
				style={{
					fontSize: 12,
					lineHeight: 16,
					fontFamily: "Inter_600SemiBold",
					color: palette[accent],
				}}>
				{label}
			</Text>
		</View>
	);

	const Hairline = ({ inset = 16 }) => (
		<View
			style={{ height: 1, marginLeft: inset, backgroundColor: palette.border }}
		/>
	);

	return (
		<View style={{ gap: 28 }}>
			{/* === Publier une offre === */}
			<PressableScale
				onPress={() => router.push("/postjob")}
				accessibilityRole='button'
				accessibilityLabel='Publier une offre'
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 14,
					padding: 16,
					borderRadius: 12,
					backgroundColor: palette.tint,
				}}>
				<View
					style={{
						width: 40,
						height: 40,
						borderRadius: 10,
						backgroundColor: "#FFFFFF33",
						alignItems: "center",
						justifyContent: "center",
					}}>
					<Plus size={22} color='#FFFFFF' strokeWidth={2.5} />
				</View>
				<View style={{ flex: 1, gap: 2 }}>
					<Text
						style={{
							fontSize: 16,
							lineHeight: 21,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						Publier une offre
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, color: "#FFFFFFCC" }}>
						Classique ou Last Minute
					</Text>
				</View>
				<ChevronRight size={20} color='#FFFFFF' />
			</PressableScale>

			{!loaded ? (
				<View style={{ gap: 28 }}>
					{[3, 2].map((rows, g) => (
						<View key={g} style={{ gap: 12 }}>
							<Skeleton width={160} height={20} />
							<View style={{ ...groupCard(palette), padding: 16, gap: 18 }}>
								{Array.from({ length: rows }).map((_, i) => (
									<View
										key={i}
										style={{
											flexDirection: "row",
											gap: 12,
											alignItems: "center",
										}}>
										<Skeleton width={32} height={32} radius={8} />
										<View style={{ flex: 1, gap: 6 }}>
											<Skeleton width='60%' height={14} />
											<Skeleton width='35%' height={12} />
										</View>
									</View>
								))}
							</View>
						</View>
					))}
				</View>
			) : (
				<Animated.View entering={FadeIn.duration(200)} style={{ gap: 28 }}>
					{/* === Missions du jour === */}
					<View style={{ gap: 12 }}>
						<SectionHeader
							title='Aujourd’hui'
							icon={Calendar}
							subtitle={
								todayJobs.length > 0
									? [
											pendingCount > 0 ? `${pendingCount} à pourvoir` : null,
											filledCount > 0
												? `${filledCount} pourvue${filledCount > 1 ? "s" : ""}`
												: null,
										]
											.filter(Boolean)
											.join(" · ")
									: null
							}
						/>
						{todayJobs.length === 0 ? (
							<SectionEmpty>
								Aucune mission programmée aujourd’hui.
							</SectionEmpty>
						) : (
							<View style={groupCard(palette)}>
								{todayJobs.map((job, idx) => {
									const info = todayApps[job.id];
									const filled = info?.filled ?? false;
									const appCount = info?.count ?? 0;
									return (
										<Pressable
											key={job.id}
											onPress={() => router.push(`/job?id=${job.id}`)}
											accessibilityRole='button'
											accessibilityLabel={`${job.title}, ${filled ? "pourvue" : "à pourvoir"}, ${appCount} candidat${appCount > 1 ? "s" : ""}`}
											style={({ pressed }) => ({
												backgroundColor: pressed
													? palette.muted20
													: "transparent",
											})}>
											{idx > 0 && <Hairline inset={60} />}
											<View
												style={{
													flexDirection: "row",
													alignItems: "center",
													gap: 12,
													paddingHorizontal: 16,
													paddingVertical: 12,
												}}>
												<View
													style={{
														width: 32,
														height: 32,
														borderRadius: 8,
														alignItems: "center",
														justifyContent: "center",
														backgroundColor: filled
															? palette.success20
															: palette.warning20,
													}}>
													{filled ? (
														<CheckCircle size={17} color={palette.success} />
													) : (
														<Briefcase size={17} color={palette.warning} />
													)}
												</View>
												<View style={{ flex: 1, gap: 2 }}>
													<Text
														numberOfLines={1}
														style={{
															fontSize: 16,
															lineHeight: 21,
															fontFamily: "Inter_500Medium",
															color: palette.text,
														}}>
														{job.title}
													</Text>
													<View
														style={{
															flexDirection: "row",
															alignItems: "center",
															gap: 6,
														}}>
														{job.city ? (
															<>
																<MapPin size={12} color={palette.muted} />
																<Text
																	style={{
																		fontSize: 13,
																		lineHeight: 18,
																		color: palette.muted,
																	}}>
																	{job.city}
																	{job.postcode
																		? ` (${job.postcode.slice(0, 2)})`
																		: ""}
																</Text>
															</>
														) : null}
														{job.isLastMinute && (
															<Chip label='Last Minute' accent='warning' />
														)}
													</View>
												</View>
												<Text
													style={{
														fontSize: 14,
														fontFamily: "Inter_500Medium",
														color: palette.muted,
													}}>
													{appCount} cand.
												</Text>
												<ChevronRight size={18} color={palette.muted} />
											</View>
										</Pressable>
									);
								})}
							</View>
						)}
					</View>

					{/* === Candidatures à traiter === */}
					<View style={{ gap: 12 }}>
						<SectionHeader
							title='À traiter'
							icon={Users}
							onAction={() => router.push("/applicationspro")}
						/>
						<View style={{ flexDirection: "row", gap: 8 }}>
							{[
								{
									key: "applied",
									value: appliedCount,
									label: appliedCount > 1 ? "Nouvelles" : "Nouvelle",
									accent: "info",
								},
								{
									key: "selected",
									value: selectedCount,
									label: "En attente de réponse",
									accent: "tint",
								},
							].map((tile) => (
								<PressableScale
									key={tile.key}
									onPress={() => router.push("/applicationspro")}
									pressedScale={0.97}
									accessibilityRole='button'
									accessibilityLabel={`${tile.value} ${tile.label}`}
									style={{
										flex: 1,
										padding: 14,
										gap: 4,
										borderRadius: 12,
										borderWidth: 1,
										borderColor: palette.border,
										backgroundColor: palette.cardBackground,
									}}>
									<Text
										style={{
											fontSize: 28,
											lineHeight: 34,
											letterSpacing: -0.5,
											fontFamily: "Inter_700Bold",
											color:
												tile.value > 0 ? palette[tile.accent] : palette.muted,
										}}>
										{tile.value}
									</Text>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											fontFamily: "Inter_500Medium",
											color: palette.muted,
										}}>
										{tile.label}
									</Text>
								</PressableScale>
							))}
						</View>

						{latestApps.length > 0 ? (
							<View style={groupCard(palette)}>
								{latestApps.map((app, idx) => {
									const name = [app.profiles?.firstname, app.profiles?.lastname]
										.filter(Boolean)
										.join(" ");
									const isNew = app.current_status === "applied";
									return (
										<Pressable
											key={app.id}
											onPress={() =>
												router.push({
													pathname: "/application",
													params: {
														id: app.job_id,
														company_id: user.id,
														apply_id: app.id,
													},
												})
											}
											accessibilityRole='button'
											accessibilityLabel={`${name}, ${app.jobs?.title || ""}, ${isNew ? "nouvelle" : "en attente de réponse"}`}
											style={({ pressed }) => ({
												backgroundColor: pressed
													? palette.muted20
													: "transparent",
											})}>
											{idx > 0 && <Hairline inset={64} />}
											<View
												style={{
													flexDirection: "row",
													alignItems: "center",
													gap: 12,
													paddingHorizontal: 16,
													paddingVertical: 12,
												}}>
												<Avatar size='sm'>
													<AvatarFallbackText>{name || "?"}</AvatarFallbackText>
													{app.profiles?.avatar_url ? (
														<AvatarImage
															source={{ uri: app.profiles.avatar_url }}
														/>
													) : null}
												</Avatar>
												<View style={{ flex: 1, gap: 2 }}>
													<Text
														numberOfLines={1}
														style={{
															fontSize: 16,
															lineHeight: 21,
															fontFamily: "Inter_500Medium",
															color: palette.text,
														}}>
														{name || "Candidat"}
													</Text>
													<Text
														numberOfLines={1}
														style={{
															fontSize: 13,
															lineHeight: 18,
															color: palette.muted,
														}}>
														{app.jobs?.isLastMinute ? "Last Minute · " : ""}
														{app.jobs?.title || "Offre"} ·{" "}
														{relativeDay(app.created_at)}
													</Text>
												</View>
												<Chip
													label={isNew ? "Nouvelle" : "Sélectionné"}
													accent={isNew ? "info" : "tint"}
												/>
											</View>
										</Pressable>
									);
								})}
							</View>
						) : (
							<SectionEmpty>
								Aucune candidature en attente pour le moment.
							</SectionEmpty>
						)}
					</View>

					{/* === Crédits Last Minute === */}
					<View
						style={{
							...groupCard(palette),
							flexDirection: "row",
							alignItems: "center",
							gap: 14,
							padding: 16,
						}}>
						<View
							style={{
								width: 40,
								height: 40,
								borderRadius: 10,
								backgroundColor: palette.warning20,
								alignItems: "center",
								justifyContent: "center",
							}}>
							<Zap size={20} color={palette.warning} />
						</View>
						<View style={{ flex: 1, gap: 2 }}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontFamily: "Inter_500Medium",
									color: palette.muted,
								}}>
								Crédits Last Minute
							</Text>
							<Text
								style={{
									fontSize: 22,
									lineHeight: 28,
									letterSpacing: -0.3,
									fontFamily: "Inter_700Bold",
									color: palette.text,
								}}>
								{lmCredits === null ? "—" : lmCredits}
								<Text
									style={{
										fontSize: 14,
										fontFamily: "Inter_400Regular",
										color: palette.muted,
									}}>
									{" "}
									restant{lmCredits !== 1 ? "s" : ""}
								</Text>
							</Text>
						</View>
						<PressableScale
							onPress={() => router.push("/buycredits")}
							pressedScale={0.95}
							accessibilityRole='button'
							accessibilityLabel='Acheter des crédits Last Minute'
							style={{
								height: 36,
								paddingHorizontal: 16,
								borderRadius: 18,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: palette.warning20,
							}}>
							<Text
								style={{
									fontSize: 15,
									fontFamily: "Inter_600SemiBold",
									color: palette.warning,
								}}>
								Acheter
							</Text>
						</PressableScale>
					</View>
				</Animated.View>
			)}

			<HomeChartsProMini refreshKey={refreshKey} />
		</View>
	);
};

export default HomePro;
