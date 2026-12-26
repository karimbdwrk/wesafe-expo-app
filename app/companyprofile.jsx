/*
 * Page publique d'une entreprise (/companyprofile?id=) : présentation et offres
 * publiées. Ouverte depuis la fiche d'une offre. Les offres d'une entreprise
 * bloquée ou supprimée sont déjà masquées en base (migration 20270103090000).
 */
import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import JobCard from "@/components/JobCard";
import {
	AboutCard,
	CenteredState,
	EmptyNote,
	OrganizationHeader,
	SectionTitle,
} from "@/components/OrganizationProfileKit";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { isVerifiedCompany } from "@/components/VerifiedBadge";

const HIDDEN_STATUSES = ["suspended", "deleted", "rejected"];

export default function CompanyProfileScreen() {
	const { id } = useLocalSearchParams();
	const insets = useSafeAreaInsets();
	const { accessToken } = useAuth();
	const { getAll } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const [company, setCompany] = useState(null);
	const [jobs, setJobs] = useState([]);
	const [state, setState] = useState("loading"); // loading | ready | unavailable | error
	const [refreshing, setRefreshing] = useState(false);

	const load = useCallback(async () => {
		if (!accessToken || !id) return;
		try {
			const [{ data: companies }, { data: offers }] = await Promise.all([
				getAll(
					"companies",
					"id, name, description, logo_url, city, postcode, subscription_status, company_status",
					`&id=eq.${id}`,
					1,
					1,
				),
				getAll(
					"jobs",
					"*,companies(logo_url, name, subscription_status, company_status)",
					// Sans les Last Minute périmées (règle en base)
					`&company_id=eq.${id}&status=eq.published&is_listed=is.true`,
					1,
					50,
					"created_at.desc",
				),
			]);
			const found = companies?.[0];
			if (!found || HIDDEN_STATUSES.includes(found.company_status)) {
				setState("unavailable");
				return;
			}
			setCompany(found);
			setJobs(offers || []);
			setState("ready");
		} catch (e) {
			setState((s) => (s === "ready" ? s : "error"));
		}
	}, [accessToken, id, getAll]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const onRefresh = async () => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	};

	const title = company?.name || "Entreprise";

	if (state !== "ready") {
		return (
			<>
				<Stack.Screen options={{ headerTitle: "Entreprise" }} />
				<CenteredState
					palette={palette}
					loading={state === "loading"}
					message={
						state === "unavailable"
							? "Cette entreprise n'est plus disponible."
							: "Impossible de charger l'entreprise. Vérifiez votre connexion."
					}
				/>
			</>
		);
	}

	return (
		<>
			<Stack.Screen options={{ headerTitle: title }} />
			<ScrollView
				style={{ flex: 1, backgroundColor: palette.background }}
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingTop: 16,
					paddingBottom: insets.bottom + 32,
					gap: 24,
				}}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						tintColor={palette.tint}
					/>
				}>
				<OrganizationHeader
					palette={palette}
					name={company.name}
					logoUrl={company.logo_url}
					verified={isVerifiedCompany(company)}
					kind='Entreprise de sécurité'
					place={company.city}
				/>

				<AboutCard palette={palette} text={company.description} />

				<View style={{ gap: 12 }}>
					<SectionTitle
						palette={palette}
						title='Offres en cours'
						count={jobs.length}
					/>
					{jobs.length ? (
						jobs.map((job) => (
							<JobCard
								key={job.id}
								id={job.id}
								title={job.title}
								category={job.category}
								company_id={job.company_id}
								city={job.city}
								postcode={job.postcode}
								department={job.department_code}
								logo={job.companies?.logo_url}
								company_name={job.companies?.name}
								verified={isVerifiedCompany(job.companies)}
								contract_type={job.contract_type}
								working_time={job.work_time}
								salary_hourly={job.salary_hourly}
								salary_amount={job.salary_amount}
								salary_min={job.salary_min}
								salary_max={job.salary_max}
								salary_type={job.salary_type}
								salary_monthly_fixed={job.salary_monthly_fixed}
								salary_monthly_min={job.salary_monthly_min}
								salary_monthly_max={job.salary_monthly_max}
								salary_annual_fixed={job.salary_annual_fixed}
								salary_annual_min={job.salary_annual_min}
								salary_annual_max={job.salary_annual_max}
								isLastMinute={job.isLastMinute}
								vacations={job.vacations}
								date_mode={job.date_mode}
								start_date_asap={job.start_date_asap}
								start_date={job.start_date}
								end_date={job.end_date}
								sponsorship_date={job.sponsorship_date}
							/>
						))
					) : (
						<EmptyNote palette={palette}>
							Aucune offre en ligne pour le moment.
						</EmptyNote>
					)}
				</View>
			</ScrollView>
		</>
	);
}
