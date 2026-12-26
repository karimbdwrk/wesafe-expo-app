import React, { useState, useCallback, useEffect } from "react";
import { useRouter } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";

import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";

import JobCard from "@/components/JobCard";
import {
	JobCardSkeleton,
	SectionEmpty,
	SectionHeader,
} from "@/components/HomeSection";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { CATEGORY } from "@/constants/categories";
import { regions } from "@/constants/regions";

import { Sparkles } from "lucide-react-native";
import { isVerifiedCompany } from "@/components/VerifiedBadge";

const getRegionName = (code) =>
	regions.find((r) => r.code === String(code))?.nom ?? String(code);

const SuggestedJobs = () => {
	const { user, userProfile } = useAuth();
	const { getAll } = useDataContext();
	const router = useRouter();

	const [suggestedJobs, setSuggestedJobs] = useState([]);
	const [loading, setLoading] = useState(!!user?.id);

	// Métiers du candidat, déclarés dans profiles.job_categories (ex: ["aps", "ssiap_1"]).
	const eligibleCategories = userProfile?.job_categories || [];

	const loadSuggestedJobs = useCallback(async () => {
		if (!user?.id) return;
		setLoading(true);
		try {
			if (eligibleCategories.length === 0) {
				setSuggestedJobs([]);
				return;
			}

			// Récupérer les offres actives correspondant aux métiers du candidat
			const inList = eligibleCategories.map((c) => `"${c}"`).join(",");
			const regionFilter = userProfile?.region_code
				? `&region_code=eq.${userProfile.region_code}`
				: "";
			const { data: jobs } = await getAll(
				"jobs",
				"*, companies(name, logo_url, subscription_status, company_status)",
				`&status=eq.published&category=in.(${inList})${regionFilter}&isLastMinute=eq.false`,
				1,
				3,
				"sponsorship_date.desc.nullslast,created_at.desc",
			);

			const now = new Date();
			const sorted = (jobs || []).sort((a, b) => {
				const aSponsored =
					a.sponsorship_date && new Date(a.sponsorship_date) >= now;
				const bSponsored =
					b.sponsorship_date && new Date(b.sponsorship_date) >= now;
				if (aSponsored && !bSponsored) return -1;
				if (!aSponsored && bSponsored) return 1;
				return 0;
			});
			setSuggestedJobs(sorted);
		} catch (err) {
			console.error("SuggestedJobs error:", err);
			setSuggestedJobs([]);
		} finally {
			setLoading(false);
		}
	}, [
		user?.id,
		userProfile?.region_code,
		eligibleCategories.join(","),
		getAll,
	]);

	useEffect(() => {
		loadSuggestedJobs();
	}, [loadSuggestedJobs]);

	// Contexte en une ligne : « Île-de-France · APS, SSIAP 1 »
	const contextLine = [
		userProfile?.region_code ? getRegionName(userProfile.region_code) : null,
		eligibleCategories
			.map(
				(key) =>
					CATEGORY.find((c) => c.id === key)?.acronym ??
					key.toUpperCase(),
			)
			.join(", ") || null,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<VStack style={{ gap: 12 }}>
			<SectionHeader
				title='Pour vous'
				icon={Sparkles}
				accent='tint'
				subtitle={contextLine}
				onAction={() =>
					router.push({
						pathname: "suggestions",
						params: { region_code: userProfile?.region_code },
					})
				}
			/>

			{loading ? (
				<JobCardSkeleton />
			) : (
				<Animated.View
					entering={FadeIn.duration(220)}
					style={{ gap: 12 }}>
					{eligibleCategories.length === 0 ? (
						<SectionEmpty
							actionLabel='Ajouter mes métiers'
							onAction={() => router.push("/prodocs")}>
							Ajoutez vos métiers pour recevoir des offres
							adaptées à votre profil.
						</SectionEmpty>
					) : suggestedJobs.length === 0 ? (
						<SectionEmpty>
							Aucune offre ne correspond à votre profil en ce
							moment.
						</SectionEmpty>
					) : (
						suggestedJobs.map((job) => (
							<JobCard
								key={job.id}
								id={job.id}
								title={job.title}
								category={job.category}
								company_id={job.company_id}
								company_name={job.companies?.name}
								verified={isVerifiedCompany(job.companies)}
								city={job.city}
								postcode={job.postcode}
								department={job.department_code}
								isLastMinute={job.isLastMinute}
								logo={job.companies?.logo_url}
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
								vacations={job?.vacations}
								date_mode={job?.date_mode}
								start_date_asap={job?.start_date_asap}
								start_date={job?.start_date}
								end_date={job?.end_date}
								sponsorship_date={job?.sponsorship_date}
							/>
						))
					)}
				</Animated.View>
			)}
		</VStack>
	);
};

export default SuggestedJobs;
