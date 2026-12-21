/**
 * Règles du mot de passe, cochées en direct pendant la saisie
 * (miroir de wesafe-dashboard/src/components/password-checklist.jsx).
 */
import React from "react";
import { View } from "react-native";
import { Check } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { PASSWORD_RULES } from "@/utils/passwordRules";

export default function PasswordChecklist({ palette, password, style }) {
	return (
		<View
			accessibilityLabel='Règles du mot de passe'
			style={[{ gap: 6, marginTop: 10, marginHorizontal: 16 }, style]}>
			{PASSWORD_RULES.map((rule) => {
				const ok = rule.test(password || "");
				return (
					<View
						key={rule.key}
						accessible
						accessibilityLabel={`${rule.label} : ${ok ? "respectée" : "manquante"}`}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}>
						<View
							style={{
								width: 16,
								height: 16,
								borderRadius: 8,
								alignItems: "center",
								justifyContent: "center",
								borderWidth: ok ? 0 : 1.5,
								borderColor: palette.muted50,
								backgroundColor: ok
									? palette.success
									: "transparent",
							}}>
							{ok ? (
								<Check size={10} color='#fff' strokeWidth={3.5} />
							) : null}
						</View>
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								color: ok ? palette.text : palette.muted,
							}}>
							{rule.label}
						</Text>
					</View>
				);
			})}
		</View>
	);
}
