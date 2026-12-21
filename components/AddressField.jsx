/**
 * Champ d'adresse avec suggestions (api-adresse.data.gouv.fr) à placer dans
 * une FormSection. La valeur est un objet { label, street, city, postcode,
 * department_code, latitude, longitude } ou null.
 * Avec `onComplementChange`, ajoute la ligne « Complément » (bâtiment, étage…,
 * colonne address_complement, migration 20270120090000).
 */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { MapPin, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { FormRow, Hairline, RowInput } from "@/components/FormKit";
import { useKeyboardAware } from "@/components/KeyboardAwareScrollView";
import { departements } from "@/constants/departements";
import { regions } from "@/constants/regions";

/**
 * Complète une adresse du champ avec le nom du département, la région et son
 * code (colonnes department / region / region_code des profils et entreprises).
 */
export const withAdministrativeArea = (address) => {
	if (!address) return null;
	const dep = departements.find((d) => d.code === address.department_code);
	const region = dep ? regions.find((r) => r.code === dep.codeRegion) : null;
	return {
		...address,
		department: dep?.nom || null,
		region: region?.nom || null,
		region_code: region?.code || null,
	};
};

/** Adresse au format du champ à partir de colonnes street/postcode/city… */
export const addressFromRow = (row) =>
	row?.city
		? {
				label: [
					row.street,
					[row.postcode, row.city].filter(Boolean).join(" "),
				]
					.filter(Boolean)
					.join(", "),
				street: row.street || null,
				city: row.city,
				postcode: row.postcode || null,
				department_code: row.department_code || null,
				latitude: row.latitude ?? null,
				longitude: row.longitude ?? null,
			}
		: null;

export default function AddressField({
	palette,
	value,
	onChange,
	label = "Adresse",
	required,
	complement,
	onComplementChange,
}) {
	const [addrQuery, setAddrQuery] = useState("");
	const [addrResults, setAddrResults] = useState([]);
	const [addrLoading, setAddrLoading] = useState(false);
	const searchTimer = useRef(null);
	const resultsRef = useRef(null);
	const keyboardAware = useKeyboardAware();

	// Suggestions affichées : les faire remonter au-dessus du clavier
	useEffect(() => {
		if (addrResults.length) keyboardAware?.scrollIntoView(resultsRef);
	}, [addrResults]);

	// Recherche d'adresse, avec un léger délai de frappe
	useEffect(() => {
		clearTimeout(searchTimer.current);
		if (value || addrQuery.trim().length < 3) {
			setAddrResults([]);
			return;
		}
		searchTimer.current = setTimeout(async () => {
			setAddrLoading(true);
			try {
				const res = await fetch(
					`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(addrQuery)}&limit=5`,
				);
				const data = await res.json();
				setAddrResults(
					(data.features || []).map((item) => {
						const ctx = (item.properties.context || "").split(", ");
						return {
							label: item.properties.label,
							street: item.properties.name,
							city: item.properties.city,
							postcode: item.properties.postcode,
							department_code: ctx[0] || null,
							latitude: item.geometry?.coordinates?.[1] ?? null,
							longitude: item.geometry?.coordinates?.[0] ?? null,
						};
					}),
				);
			} catch {
				setAddrResults([]);
			} finally {
				setAddrLoading(false);
			}
		}, 300);
		return () => clearTimeout(searchTimer.current);
	}, [addrQuery, value]);

	return (
		<>
			{value ? (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						minHeight: 56,
						paddingHorizontal: 16,
						paddingVertical: 10,
					}}>
					<MapPin size={18} color={palette.tint} />
					<Text
						style={{
							flex: 1,
							fontSize: 16,
							lineHeight: 21,
							color: palette.text,
						}}>
						{value.label}
					</Text>
					<Pressable
						onPress={() => {
							onChange(null);
							setAddrQuery("");
						}}
						hitSlop={10}
						accessibilityRole='button'
						accessibilityLabel="Changer d'adresse">
						<X size={18} color={palette.muted} />
					</Pressable>
				</View>
			) : (
				<>
					<FormRow
						palette={palette}
						label={label}
						required={required}
						last={!addrResults.length}>
						<RowInput
							palette={palette}
							value={addrQuery}
							onChangeText={setAddrQuery}
							placeholder='Numéro, rue, ville'
							autoCorrect={false}
						/>
						{addrLoading ? (
							<ActivityIndicator
								size='small'
								color={palette.muted}
							/>
						) : null}
					</FormRow>
					<View ref={resultsRef} collapsable={false}>
						{addrResults.map((r, i) => (
							<View key={`${r.label}-${i}`}>
								<Pressable
									onPress={() => {
										onChange(r);
										setAddrResults([]);
									}}
									accessibilityRole='button'
									style={({ pressed }) => ({
										backgroundColor: pressed
											? palette.muted20
											: "transparent",
									})}>
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 12,
											minHeight: 48,
											paddingHorizontal: 16,
										}}>
										<MapPin
											size={16}
											color={palette.muted}
										/>
										<Text
											numberOfLines={1}
											style={{
												flex: 1,
												fontSize: 15,
												lineHeight: 20,
												color: palette.text,
											}}>
											{r.label}
										</Text>
									</View>
								</Pressable>
								{i < addrResults.length - 1 && (
									<Hairline
										palette={palette}
										inset={16 + 16 + 12}
									/>
								)}
							</View>
						))}
					</View>
				</>
			)}
			{onComplementChange ? (
				<>
					<Hairline palette={palette} />
					<FormRow palette={palette} label='Complément' last>
						<RowInput
							palette={palette}
							value={complement ?? ""}
							onChangeText={onComplementChange}
							placeholder='Bâtiment, étage, porte…'
							maxLength={120}
							textContentType='streetAddressLine2'
							autoComplete='address-line2'
						/>
					</FormRow>
				</>
			) : null}
		</>
	);
}
