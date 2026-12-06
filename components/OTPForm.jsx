import React, { useRef, useState, useEffect } from "react";
import { View, TextInput } from "react-native";
import { HStack } from "@/components/ui/hstack";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";

export default function OTPForm({ onSubmit, status, onReset }) {
	const [otp, setOtp] = useState(new Array(6).fill(""));
	const inputs = useRef([]);
	const { isDark } = useTheme();

	useEffect(() => {
		if (status === "error") {
			const t = setTimeout(() => {
				setOtp(new Array(6).fill(""));
				inputs.current[0]?.focus();
			}, 700);
			return () => clearTimeout(t);
		}
	}, [status]);

	const handleChange = (text, index) => {
		if (status && onReset) onReset();
		if (/^\d$/.test(text)) {
			const newOtp = [...otp];
			newOtp[index] = text;
			setOtp(newOtp);
			if (index < 5) {
				inputs.current[index + 1].focus();
			} else {
				onSubmit(newOtp.join(""));
			}
		} else if (text === "") {
			const newOtp = [...otp];
			newOtp[index] = "";
			setOtp(newOtp);
		}
	};

	const handleKeyPress = (e, index) => {
		if (
			e.nativeEvent.key === "Backspace" &&
			otp[index] === "" &&
			index > 0
		) {
			inputs.current[index - 1].focus();
		}
	};

	const palette = isDark ? Colors.dark : Colors.light;
	const borderColor =
		status === "success"
			? palette.success
			: status === "error"
				? palette.danger
				: palette.border;

	return (
		<View style={{ paddingVertical: 20 }}>
			<HStack style={{ gap: 8 }} justifyContent='center'>
				{otp.map((digit, index) => (
					<TextInput
						key={index}
						ref={(ref) => (inputs.current[index] = ref)}
						accessibilityLabel={`Chiffre ${index + 1} sur 6`}
						style={{
							width: 44,
							height: 54,
							borderWidth: status || digit ? 2 : 1,
							borderColor:
								!status && digit ? palette.tint : borderColor,
							borderRadius: 10,
							fontSize: 22,
							fontFamily: "Inter_600SemiBold",
							textAlign: "center",
							color: palette.text,
							backgroundColor: palette.background,
						}}
						keyboardType='number-pad'
						maxLength={1}
						value={digit}
						onChangeText={(text) => handleChange(text, index)}
						onKeyPress={(e) => handleKeyPress(e, index)}
						textAlign='center'
					/>
				))}
			</HStack>
		</View>
	);
}
