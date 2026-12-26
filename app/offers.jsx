import React, { useState, useEffect, useCallback, useRef } from "react";
import { ScrollView, View, RefreshControl } from "react-native";
import { useLocalSearchParams, useFocusEffect, useRouter } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";

import JobCard from "@/components/JobCard";
import { JobCardSkeleton } from "@/components/HomeSection";
import {
	ListSummary,
	ListEmpty,
	PaginationBar,
	PAGINATION_SPACE,
} from "@/components/ApplicationsListUI";

import { Briefcase, Zap } from "lucide-react-native";

import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { isVerifiedCompany } from "@/components/VerifiedBadge";

const ITEMS_PER_PAGE = 10;

const OffersScreen = () => {
	const scrollRef = useRef(null);
	const { accessToken, user, signOut } = useAuth();
	const { getAll } = useDataContext();
	const { isDark } = useTheme();
	const bg = isDark ? Colors.dark.background : Colors.light.background;
	const cardBg = isDark
		? Colors.dark.cardBackground
		: Colors.light.cardBackground;
	const border = isDark ? Colors.dark.border : Colors.light.border;
	const textPrimary = isDark ? Colors.dark.text : Colors.light.text;
	const { isLastMinute } = useLocalSearchParams();

	const [refreshing, setRefreshing] = useState(false);

	const [isLoading, setIsLoading] = useState(false);
	const [page, setPage] = useState(1);
	const [offers, setOffers] = useState([]);

	const [totalCount, setTotalCount] = useState(0);
	const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		await loadDataOffers();
		setRefreshing(false);
	}, []);

	const loadDataOffers = async () => {
		setIsLoading(true);
		const lastMinuteFilter =
			isLastMinute !== undefined && isLastMinute !== "undefined"
				? `&isLastMinute=eq.${isLastMinute}`
				: "";
		let filters = `&company_id=eq.${user.id}${lastMinuteFilter}`;
		const { data, totalCount } = await getAll(
			"jobs",
			"*, companies(name, logo_url, subscription_status, company_status)",
			filters,
			page,
			ITEMS_PER_PAGE,
			"created_at.desc",
		);
		setOffers(data);
		setTotalCount(totalCount);
		setIsLoading(false);
	};

	useFocusEffect(
		useCallback(() => {
			loadDataOffers();
		}, [page]),
	);

	const handleNext = () => {
		setPage((prev) => prev + 1);
		scrollRef.current?.scrollTo({ y: 0, animated: true });
	};
	const handlePrev = () => {
		setPage((prev) => Math.max(prev - 1, 1));
		scrollRef.current?.scrollTo({ y: 0, animated: true });
	};

	const router = useRouter();
	const { userCompany } = useAuth();
	const palette = isDark ? Colors.dark : Colors.light;
	const lastMinuteOnly = isLastMinute === "true";
	const canPublish = userCompany?.company_status === "active";

	const summary = `${totalCount} offre${totalCount > 1 ? "s" : ""}${
		lastMinuteOnly ? " Last Minute" : ""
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
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						tintColor={palette.muted}
					/>
				}>
				{isLoading && !refreshing ? (
					<View style={{ gap: 12 }}>
						{[0, 1, 2].map((i) => (
							<JobCardSkeleton key={i} />
						))}
					</View>
				) : !offers.length ? (
					<ListEmpty
						icon={lastMinuteOnly ? Zap : Briefcase}
						title={
							lastMinuteOnly
								? "Aucune offre Last Minute"
								: "Aucune offre publiée"
						}
						actionLabel='Publier une offre'
						onAction={
							canPublish
								? () => router.push("/postjob")
								: undefined
						}>
						{canPublish
							? "Publiez votre première offre pour recevoir des candidatures."
							: "Vous pourrez publier des offres dès que votre entreprise sera validée."}
					</ListEmpty>
				) : (
					<Animated.View
						entering={FadeIn.duration(200)}
						style={{ gap: 12 }}>
						<ListSummary>{summary}</ListSummary>
						{offers.map((offer) => (
							<JobCard
								key={offer?.id}
								id={offer?.id}
								title={offer?.title}
								category={offer?.category}
								company_id={offer?.company_id}
								city={offer?.city}
								postcode={offer?.postcode}
								department={offer?.department_code}
								logo={offer?.companies?.logo_url}
								company_name={offer?.companies?.name}
								verified={isVerifiedCompany(offer?.companies)}
								isArchived={offer.status === "archived"}
								contract_type={offer?.contract_type}
								working_time={offer?.work_time}
								salary_hourly={offer?.salary_hourly}
								salary_amount={offer?.salary_amount}
								salary_min={offer?.salary_min}
								salary_max={offer?.salary_max}
								salary_type={offer?.salary_type}
								salary_monthly_fixed={
									offer?.salary_monthly_fixed
								}
								salary_monthly_min={offer?.salary_monthly_min}
								salary_monthly_max={offer?.salary_monthly_max}
								salary_annual_fixed={offer?.salary_annual_fixed}
								salary_annual_min={offer?.salary_annual_min}
								salary_annual_max={offer?.salary_annual_max}
								isLastMinute={offer?.isLastMinute}
								vacations={offer?.vacations}
								date_mode={offer?.date_mode}
								start_date_asap={offer?.start_date_asap}
								start_date={offer?.start_date}
								end_date={offer?.end_date}
								sponsorship_date={offer?.sponsorship_date}
							/>
						))}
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

export default OffersScreen;
