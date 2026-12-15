import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import CodeInput from "@/components/CodeInput";

/** Code d'inscription : envoi automatique au 6e chiffre, remise à zéro après une erreur. */
export default function OTPForm({ onSubmit, status, onReset }) {
	const [code, setCode] = useState("");
	const inputRef = useRef(null);

	useEffect(() => {
		if (status !== "error") return;
		const t = setTimeout(() => {
			setCode("");
			onReset?.();
			inputRef.current?.focus();
		}, 700);
		return () => clearTimeout(t);
	}, [status]);

	const handleChange = (next) => {
		if (status && onReset) onReset();
		setCode(next);
	};

	return (
		<View style={{ paddingVertical: 20 }}>
			<CodeInput
				ref={inputRef}
				value={code}
				onChange={handleChange}
				onComplete={onSubmit}
				status={status}
			/>
		</View>
	);
}
