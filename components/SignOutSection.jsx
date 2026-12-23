import React, { useState } from "react";
import { LogOut } from "lucide-react-native";

import { FormSection } from "@/components/FormKit";
import { ChoiceRow } from "@/components/DocumentKit";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAuth } from "@/context/AuthContext";
import { useDataContext } from "@/context/DataContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { SIGN_OUT } from "@/utils/activityEvents";

/**
 * Bouton « Se déconnecter » commun à tous les écrans de compte (centre,
 * entreprise, candidat, paramètres, finalisation) et sa confirmation.
 * La redirection vers /connexion est faite par app/_layout.jsx.
 */
export default function SignOutSection() {
	const { signOut } = useAuth();
	const { trackActivity } = useDataContext();
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;
	const [open, setOpen] = useState(false);

	const confirm = () => {
		setOpen(false);
		trackActivity(SIGN_OUT);
		signOut();
	};

	return (
		<>
			<FormSection palette={palette}>
				<ChoiceRow
					palette={palette}
					icon={LogOut}
					tone='danger'
					title='Se déconnecter'
					trailing={null}
					onPress={() => setOpen(true)}
					last
				/>
			</FormSection>
			<ConfirmDialog
				isOpen={open}
				onClose={() => setOpen(false)}
				icon={LogOut}
				accent='danger'
				title='Se déconnecter ?'
				message='Vous pourrez vous reconnecter à tout moment avec vos identifiants.'
				confirmLabel='Se déconnecter'
				onConfirm={confirm}
				stacked
			/>
		</>
	);
}
