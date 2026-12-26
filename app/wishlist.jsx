import React, { useState, useEffect, useCallback, useRef } from "react";
import { ScrollView, View, RefreshControl } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";

import { Bookmark } from "lucide-react-native";

import JobCard from "@/components/JobCard";
import { JobCardSkeleton } from "@/components/HomeSection";
import {
	ListSummary,
	ListEmpty,
	PaginationBar,
	PAGINATION_SPACE,
} from "@/components/ApplicationsListUI";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { isVerifiedCompany } from "@/components/VerifiedBadge";

const ITEMS_PER_PAGE = 5;

const WishlistScreen = () => {
	const scrollRef = useRef(null);
	const { accessToken, user, signOut } = useAuth();
	const { getAll, isLoading } = useDataContext();
	const { isDark } = useTheme();

	const [refreshing, setRefreshing] = useState(false);

	const [page, setPage] = useState(1);
	const [wishes, setWishes] = useState([]);

	const [totalCount, setTotalCount] = useState(0);
	const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
	const [currentScrollY, setCurrentScrollY] = useState(0);

	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		await loadData();
		setRefreshing(false);
	}, []);

	const loadData = async () => {
		const { data, totalCount } = await getAll(
			"wishlists",
			"*,jobs(*, companies(*))",
			`&jobs.status=eq.published&jobs=not.is.null&profile_id=eq.${user.id}`,
			page,
			ITEMS_PER_PAGE,
			"created_at.desc",
		);
		console.log(data, data.length);
		setWishes(data);
		setTotalCount(totalCount);
	};

	useFocusEffect(
		useCallback(() => {
			loadData();
		}, [page]),
	);

	// Favori retiré depuis cette liste : la carte disparaît tout de suite,
	// puis la page est rechargée pour remonter l'offre suivante
	const handleWishlistChange = (jobId, isNowInWishlist) => {
		if (isNowInWishlist) return;
		setWishes((list) => list.filter((w) => w.job_id !== jobId));
		setTotalCount((c) => Math.max(c - 1, 0));
		if (wishes.length === 1 && page > 1) {
			setPage((p) => p - 1);
		} else if (totalCount > page * ITEMS_PER_PAGE) {
			loadData();
		}
	};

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

	const router = useRouter();
	const palette = isDark ? Colors.dark : Colors.light;
	// Squelettes tant que le premier chargement n'a pas abouti (évite un flash de l'état vide)
	const hasFetched = useRef(false);
	if (isLoading) hasFetched.current = true;
	const showSkeleton =
		!refreshing && !wishes.length && (isLoading || !hasFetched.current);
	const summary = `${totalCount} offre${totalCount > 1 ? "s" : ""} enregistrée${
		totalCount > 1 ? "s" : ""
	}${totalPages > 1 ? ` · page ${page} sur ${totalPages}` : ""}`;

	return (
		<View style={{ flex: 1, backgroundColor: palette.background }}>
			<ScrollView
				ref={scrollRef}
				style={{ flex: 1 }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: totalPages > 1 ? PAGINATION_SPACE + 16 : 32,
				}}
				onScroll={(event) =>
					setCurrentScrollY(event.nativeEvent.contentOffset.y)
				}
				scrollEventThrottle={64}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						tintColor={palette.muted}
					/>
				}>
				{showSkeleton ? (
					<View style={{ gap: 12 }}>
						{[0, 1, 2].map((i) => (
							<JobCardSkeleton key={i} />
						))}
					</View>
				) : !wishes.length ? (
					<ListEmpty
						icon={Bookmark}
						title='Aucune offre enregistrée'
						actionLabel='Parcourir les offres'
						onAction={() => router.push("/tabs/(tabs)/tab2")}>
						Touchez le signet d'une offre pour la retrouver ici et
						postuler plus tard.
					</ListEmpty>
				) : (
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{ gap: 12 }}>
						<ListSummary>{summary}</ListSummary>
						{wishes.map((app) => {
							const job = app.jobs;
							return (
								<Animated.View
									key={app.job_id}
									exiting={FadeOut.duration(200)}
									layout={LinearTransition.springify()
										.damping(26)
										.stiffness(260)}>
								<JobCard
									onWishlistChange={handleWishlistChange}
									id={app.job_id}
									title={job?.title}
									category={job?.category}
									company_id={
										job?.companies ? job.companies.id : null
									}
									company_name={
										job?.companies
											? job.companies.name
											: "Entreprise"
									}
									verified={isVerifiedCompany(job?.companies)}
									logo={
										job?.companies
											? job.companies.logo_url
											: null
									}
									city={job?.city}
									postcode={job?.postcode}
									department={job?.department_code}
									isArchived={app.jobs ? false : true}
									isLastMinute={job?.isLastMinute}
									contract_type={job?.contract_type}
									working_time={job?.work_time}
									salary_hourly={job?.salary_hourly}
									salary_amount={job?.salary_amount}
									salary_min={job?.salary_min}
									salary_max={job?.salary_max}
									salary_type={job?.salary_type}
									salary_monthly_fixed={
										job?.salary_monthly_fixed
									}
									salary_monthly_min={job?.salary_monthly_min}
									salary_monthly_max={job?.salary_monthly_max}
									salary_annual_fixed={
										job?.salary_annual_fixed
									}
									salary_annual_min={job?.salary_annual_min}
									salary_annual_max={job?.salary_annual_max}
									vacations={job?.vacations}
									date_mode={job?.date_mode}
									start_date_asap={job?.start_date_asap}
									start_date={job?.start_date}
									end_date={job?.end_date}
									sponsorship_date={job?.sponsorship_date}
								/>
								</Animated.View>
							);
						})}
					</Animated.View>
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

export default WishlistScreen;
