import React, { useState, useEffect, useCallback, useRef } from "react";
import { ScrollView, RefreshControl, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { createSupabaseClient } from "@/lib/supabase";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { useRouter } from "expo-router";

import ApplyCard, { ApplyCardSkeleton } from "@/components/ApplyCard";
import {
	ListEmpty,
	ListSummary,
	PaginationBar,
	PAGINATION_SPACE,
} from "@/components/ApplicationsListUI";

import { Inbox } from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

const ITEMS_PER_PAGE = 10;

const ApplicationsScreen = () => {
	// Fonctions de pagination
	const scrollRef = useRef(null);
	const { accessToken, user, signOut, role } = useAuth();
	const { getAll, isLoading } = useDataContext();
	const { isDark } = useTheme();

	const router = useRouter();
	const [refreshing, setRefreshing] = useState(false);
	const [hasLoaded, setHasLoaded] = useState(false);

	const [page, setPage] = useState(1);
	const [applications, setApplications] = useState([]);

	const [totalCount, setTotalCount] = useState(0);
	const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
	const [currentScrollY, setCurrentScrollY] = useState(0);

	// Fonction pour charger les candidatures paginées
	const loadDataApplications = async () => {
		setRefreshing(true);
		try {
			const { data, totalCount } = await getAll(
				"applications",
				"*,jobs(*), companies(*)",
				`&jobs.is_archived=eq.FALSE&jobs=not.is.null&candidate_id=eq.${user.id}`,
				page,
				ITEMS_PER_PAGE,
				"updated_at.desc.nullslast,created_at.desc",
			);
			setApplications(data);
			setTotalCount(totalCount);
		} finally {
			if (currentScrollY !== 0) {
				scrollRef.current?.scrollTo({ y: 0, animated: true });
			}
			setRefreshing(false);
			setHasLoaded(true);
		}
	};

	// Rafraîchissement manuel
	const onRefresh = () => {
		loadDataApplications();
	};

	// Chargement initial et à chaque changement de page
	useEffect(() => {
		if (user && user.id) {
			loadDataApplications();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [page, user]);

	// Recharger les applications quand on revient sur le screen
	useFocusEffect(
		useCallback(() => {
			if (!user?.id || !accessToken) return;

			// Recharger uniquement les applications qui ont candidate_notification=true
			const appsWithNotification = applications.filter(
				(app) => app.candidate_notification,
			);

			if (appsWithNotification.length === 0) return;

			console.log(
				"🔄 Refresh applications avec notifications:",
				appsWithNotification.length,
			);

			const supabase = createSupabaseClient(accessToken);
			Promise.all(
				appsWithNotification.map((app) =>
					supabase
						.from("applications")
						.select("*")
						.eq("id", app.id)
						.single(),
				),
			).then((results) => {
				results.forEach(({ data, error }) => {
					if (!error && data) {
						console.log(
							"✅ App rechargée:",
							data.id,
							"candidate_notification:",
							data.candidate_notification,
						);
						setApplications((prevApps) =>
							prevApps.map((app) =>
								app.id === data.id
									? {
											...app,
											candidate_notification:
												data.candidate_notification,
											company_notification:
												data.company_notification,
											current_status: data.current_status,
											updated_at: data.updated_at,
										}
									: app,
							),
						);
					}
				});
			});
		}, [user?.id, accessToken, applications]),
	);

	// Mettre à jour une application quand une notification arrive
	useEffect(() => {
		if (!user?.id || !accessToken) return;

		const supabase = createSupabaseClient(accessToken);

		// Écouter les INSERT sur la table notifications
		const channel = supabase
			.channel(`notifications-trigger-${user.id}`)
			.on(
				"postgres_changes",
				{
					event: "INSERT",
					schema: "public",
					table: "notifications",
					filter: `recipient_id=eq.${user.id}`,
				},
				async (payload) => {
					console.log(
						"📢 Notification INSERT:",
						payload.new.entity_id,
					);

					// Si c'est une notification de type message, recharger l'application
					if (
						payload.new.entity_type === "message" &&
						payload.new.entity_id
					) {
						console.log(
							"🔔 Notification reçue, refresh application:",
							payload.new.entity_id,
						);

						const { data, error } = await supabase
							.from("applications")
							.select("*")
							.eq("id", payload.new.entity_id)
							.single();

						if (!error && data) {
							console.log(
								"✅ App rechargée:",
								data.id,
								"candidate_notification:",
								data.candidate_notification,
							);
							setApplications((prevApps) => {
								// Retirer l'application de sa position actuelle
								const otherApps = prevApps.filter(
									(app) => app.id !== data.id,
								);

								// Trouver l'application originale pour conserver les relations
								const originalApp = prevApps.find(
									(app) => app.id === data.id,
								);

								if (!originalApp) return prevApps;

								// Créer l'application mise à jour avec relations préservées
								const updatedApp = {
									...originalApp,
									candidate_notification:
										data.candidate_notification,
									company_notification:
										data.company_notification,
									current_status: data.current_status,
									updated_at: data.updated_at,
								};

								// Remettre l'application mise à jour en premier
								return [updatedApp, ...otherApps];
							});
						}
					}
				},
			)
			.subscribe();

		return () => {
			supabase.removeChannel(channel);
		};
	}, [user?.id, accessToken]);

	const handleNext = () => {
		setPage((prev) => prev + 1);
		if (currentScrollY !== 0) {
			scrollRef.current?.scrollTo({ y: 0, animated: true });
		}
	};
	const handlePrev = () => {
		setPage((prev) => Math.max(prev - 1, 1));
		if (currentScrollY !== 0) {
			scrollRef.current?.scrollTo({ y: 0, animated: true });
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				ref={scrollRef}
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: totalPages > 1 ? PAGINATION_SPACE : 32,
				}}
				onScroll={(event) =>
					setCurrentScrollY(event.nativeEvent.contentOffset.y)
				}
				scrollEventThrottle={64}
				refreshControl={
					<RefreshControl
						refreshing={refreshing && hasLoaded}
						onRefresh={onRefresh}
						tintColor={palette.muted}
					/>
				}>
				{!hasLoaded ? (
					<View style={{ gap: 12 }}>
						{[0, 1, 2].map((i) => (
							<ApplyCardSkeleton key={i} />
						))}
					</View>
				) : !applications.length ? (
					<ListEmpty
						icon={Inbox}
						title='Aucune candidature'
						actionLabel='Voir les offres'
						onAction={() => router.push("/tabs/(tabs)/tab2")}>
						Vos candidatures et leur avancement apparaîtront ici.
					</ListEmpty>
				) : (
					<Reanimated.View
						key={page}
						entering={FadeIn.duration(200)}
						style={{ gap: 12 }}>
						<ListSummary>
							{totalCount} candidature{totalCount > 1 ? "s" : ""}
						</ListSummary>
						{applications.map((app) => (
							<ApplyCard
								key={`${app.id}-${app.candidate_notification}-${app.company_notification}-${app.current_status}`}
								id={app.job_id}
								title={app.jobs.title}
								category={app.jobs.category}
								company_id={app.company_id}
								isRefused={app.isRefused}
								apply_id={app.id}
								status={app.current_status}
								application={app}
								contract_type={app?.jobs?.contract_type}
								working_time={app?.jobs?.work_time}
								salary_hourly={app?.jobs?.salary_hourly}
								salary_amount={app?.jobs?.salary_amount}
								salary_min={app?.jobs?.salary_min}
								salary_max={app?.jobs?.salary_max}
								salary_type={app?.jobs?.salary_type}
								salary_monthly_fixed={
									app?.jobs?.salary_monthly_fixed
								}
								salary_monthly_min={
									app?.jobs?.salary_monthly_min
								}
								salary_monthly_max={
									app?.jobs?.salary_monthly_max
								}
								salary_annual_fixed={
									app?.jobs?.salary_annual_fixed
								}
								salary_annual_min={app?.jobs?.salary_annual_min}
								salary_annual_max={app?.jobs?.salary_annual_max}
							/>
						))}
					</Reanimated.View>
				)}
			</ScrollView>
			{totalPages > 1 && (
				<PaginationBar
					page={page}
					totalPages={totalPages}
					onPrev={handlePrev}
					onNext={handleNext}
				/>
			)}
		</View>
	);
};

export default ApplicationsScreen;
