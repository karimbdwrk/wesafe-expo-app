import React from "react";

import CodeInput from "@/components/CodeInput";

/** Code de signature du contrat : simple enveloppe de CodeInput. */
export const OtpCodeInput = ({ value, onChange, length = 6, isInvalid = false }) => (
	<CodeInput
		value={value ?? ""}
		onChange={onChange}
		length={length}
		status={isInvalid ? "error" : null}
	/>
);
