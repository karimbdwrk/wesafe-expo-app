/*
 * Encarts publicitaires de l'accueil candidat, sous « Bonjour » : visuels 4:3
 * d'entreprises et de centres de formation, en carrousel s'il y en a plusieurs.
 * Gérés par le super admin sur le site (/dashboard/publicites). La sélection
 * (période, zone, métiers du candidat) est faite en base par la RPC
 * candidate_home_ads() ; affichages et clics comptés par track_home_ad()
 * (migration 20270111090000_home_ads.sql).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Image, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import * as WebBrowser from "expo-web-browser";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { createSupabaseClient } from "@/lib/supabase";

const AUTOPLAY_MS = 6000;
// Après un glissement manuel, le défilement automatique attend un peu
const RESUME_AFTER_MS = 10000;

const HomeAdsCarousel = () => {
	const { accessToken, role } = useAuth();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const router = useRouter();
	const reduceMotion = useReducedMotion();

	const [ads, setAds] = useState([]);
	const [width, setWidth] = useState(0);
	const [index, setIndex] = useState(0);
	const listRef = useRef(null);
	const seenRef = useRef(new Set());
	const pausedUntilRef = useRef(0);

	const load = useCallback(async () => {
		if (!accessToken || role !== "candidat") {
			setAds([]);
			return;
		}
		const { data, error } = await createSupabaseClient(accessToken).rpc(
			"candidate_home_ads",
		);
		// En cas d'erreur, pas d'encart : l'accueil reste utilisable
		if (error) return;
		setAds(Array.isArray(data) ? data : []);
	}, [accessToken, role]);

	useFocusEffect(
		useCallback(() => {
			load();
		}, [load]),
	);

	const track = useCallback(
		(adId, kind) => {
			if (!accessToken) return;
			createSupabaseClient(accessToken)
				.rpc("track_home_ad", { p_ad: adId, p_kind: kind })
				.then(() => {}, () => {});
		},
		[accessToken],
	);

	// Un affichage par publicité et par visite de l'accueil
	useEffect(() => {
		const ad = ads[index];
		if (!ad || seenRef.current.has(ad.id)) return;
		seenRef.current.add(ad.id);
		track(ad.id, "impression");
	}, [ads, index, track]);

	useFocusEffect(
		useCallback(() => {
			seenRef.current = new Set();
		}, []),
	);

	// Défilement automatique (désactivé si « Réduire les animations »)
	useEffect(() => {
		if (ads.length < 2 || !width || reduceMotion) return;
		const timer = setInterval(() => {
			if (Date.now() < pausedUntilRef.current) return;
			const next = (index + 1) % ads.length;
			listRef.current?.scrollToOffset({ offset: next * width, animated: true });
			setIndex(next);
		}, AUTOPLAY_MS);
		return () => clearInterval(timer);
	}, [ads.length, width, index, reduceMotion]);

	// Garde l'index dans les bornes si la liste change
	useEffect(() => {
		if (index >= ads.length && ads.length) setIndex(0);
	}, [ads.length, index]);

	const open = async (ad) => {
		if (ad.link_type === "none") return;
		track(ad.id, "click");
		if (ad.link_type === "url" && ad.link_url) {
			await WebBrowser.openBrowserAsync(ad.link_url).catch(() => {});
		} else if (ad.link_type === "app" && ad.app_route) {
			router.push(ad.app_route);
		}
	};

	if (!ads.length) return null;

	const height = width ? Math.round((width * 3) / 4) : 0;

	return (
		<View
			onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
			style={{ gap: 10 }}>
			{width > 0 && (
				<FlatList
					ref={listRef}
					data={ads}
					keyExtractor={(ad) => ad.id}
					horizontal
					pagingEnabled
					showsHorizontalScrollIndicator={false}
					decelerationRate='fast'
					getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
					style={{ borderRadius: 12 }}
					onScrollBeginDrag={() => {
						pausedUntilRef.current = Date.now() + RESUME_AFTER_MS;
					}}
					onMomentumScrollEnd={(e) => {
						const i = Math.round(e.nativeEvent.contentOffset.x / width);
						if (i !== index) setIndex(i);
					}}
					renderItem={({ item: ad }) => (
						<PressableScale
							onPress={() => open(ad)}
							disabled={ad.link_type === "none"}
							pressedScale={0.98}
							accessibilityRole={ad.link_type === "none" ? "image" : "link"}
							accessibilityLabel={`Publicité ${ad.advertiser_name} : ${ad.title}`}
							accessibilityHint={
								ad.link_type === "url"
									? "Ouvre le site de l'annonceur"
									: ad.link_type === "app"
										? "Ouvre la page associée"
										: undefined
							}
							style={{ width, height }}>
							<View
								style={{
									flex: 1,
									borderRadius: 12,
									overflow: "hidden",
									backgroundColor: palette.cardBackground,
									borderWidth: 1,
									borderColor: palette.border,
								}}>
								<Image
									source={{ uri: ad.image_url }}
									resizeMode='cover'
									style={{ width: "100%", height: "100%" }}
									accessible={false}
								/>
								<View
									style={{
										position: "absolute",
										top: 10,
										left: 10,
										paddingHorizontal: 8,
										paddingVertical: 3,
										borderRadius: 999,
										backgroundColor: "rgba(0,0,0,0.55)",
									}}>
									<Text
										numberOfLines={1}
										maxFontSizeMultiplier={1.3}
										style={{
											fontSize: 11,
											lineHeight: 14,
											fontFamily: "Inter_500Medium",
											color: "#FFFFFF",
										}}>
										Publicité · {ad.advertiser_name}
									</Text>
								</View>
							</View>
						</PressableScale>
					)}
				/>
			)}
			{ads.length > 1 && (
				<View
					style={{
						flexDirection: "row",
						justifyContent: "center",
						gap: 6,
					}}
					accessible
					accessibilityLabel={`Publicité ${index + 1} sur ${ads.length}`}>
					{ads.map((ad, i) => (
						<View
							key={ad.id}
							style={{
								width: i === index ? 16 : 6,
								height: 6,
								borderRadius: 3,
								backgroundColor:
									i === index ? palette.tint : palette.muted50,
							}}
						/>
					))}
				</View>
			)}
		</View>
	);
};

export default HomeAdsCarousel;
