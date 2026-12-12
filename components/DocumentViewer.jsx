/**
 * Visionneuse de document dans l'app (au lieu du navigateur) :
 *   • photo : plein écran sur fond noir, zoom par pincement (iOS) ;
 *   • PDF : affiché dans une WebView (rendu PDF natif d'iOS).
 * Android ne sait pas afficher un PDF dans une WebView : utiliser
 * openDocument(), qui ouvre alors le PDF dans un onglet intégré à l'app
 * (Custom Tab) plutôt que dans le navigateur.
 */
import React, { useState } from "react";
import {
	ActivityIndicator,
	Image,
	Modal,
	Platform,
	ScrollView,
	StatusBar,
	View,
	useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as WebBrowser from "expo-web-browser";
import { X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import PressableScale from "@/components/PressableScale";

export const isPdfUrl = (url) =>
	String(url || "")
		.split("?")[0]
		.toLowerCase()
		.endsWith(".pdf");

/**
 * Ouvre un document : renvoie true si la visionneuse doit s'afficher,
 * false si le document a été ouvert autrement (PDF sur Android).
 */
export const openDocument = async (url) => {
	if (Platform.OS === "android" && isPdfUrl(url)) {
		await WebBrowser.openBrowserAsync(url).catch(() => {});
		return false;
	}
	return true;
};

export default function DocumentViewer({ url, title, visible, onClose }) {
	const insets = useSafeAreaInsets();
	const { width, height } = useWindowDimensions();
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const pdf = isPdfUrl(url);

	return (
		<Modal
			visible={visible}
			animationType='slide'
			presentationStyle='fullScreen'
			onRequestClose={onClose}
			onShow={() => {
				setLoading(true);
				setFailed(false);
			}}>
			<StatusBar barStyle='light-content' />
			<View style={{ flex: 1, backgroundColor: pdf ? "#FFFFFF" : "#000000" }}>
				{/* En-tête : titre et fermeture */}
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						paddingTop: insets.top + 8,
						paddingBottom: 10,
						paddingHorizontal: 16,
						backgroundColor: "#000000",
					}}>
					<Text
						numberOfLines={1}
						style={{
							flex: 1,
							fontSize: 17,
							lineHeight: 22,
							fontFamily: "Inter_600SemiBold",
							color: "#FFFFFF",
						}}>
						{title || "Document"}
					</Text>
					<PressableScale
						onPress={onClose}
						pressedScale={0.9}
						hitSlop={10}
						accessibilityRole='button'
						accessibilityLabel='Fermer'
						style={{
							width: 32,
							height: 32,
							borderRadius: 16,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: "rgba(255,255,255,0.18)",
						}}>
						<X size={18} color='#FFFFFF' />
					</PressableScale>
				</View>

				{failed ? (
					<View
						style={{
							flex: 1,
							alignItems: "center",
							justifyContent: "center",
							padding: 32,
							backgroundColor: "#000000",
						}}>
						<Text
							style={{
								fontSize: 15,
								lineHeight: 21,
								color: "rgba(255,255,255,0.75)",
								textAlign: "center",
							}}>
							Impossible d'afficher ce document. Vérifiez votre connexion puis
							réessayez.
						</Text>
					</View>
				) : pdf ? (
					<WebView
						source={{ uri: url }}
						style={{ flex: 1 }}
						onLoadEnd={() => setLoading(false)}
						onError={() => setFailed(true)}
						originWhitelist={["*"]}
					/>
				) : (
					<ScrollView
						style={{ flex: 1 }}
						contentContainerStyle={{
							flexGrow: 1,
							alignItems: "center",
							justifyContent: "center",
						}}
						maximumZoomScale={4}
						minimumZoomScale={1}
						centerContent
						showsHorizontalScrollIndicator={false}
						showsVerticalScrollIndicator={false}>
						<Image
							source={{ uri: url }}
							resizeMode='contain'
							accessibilityLabel={title || "Document"}
							style={{
								width,
								height: height - insets.top - insets.bottom - 60,
							}}
							onLoadEnd={() => setLoading(false)}
							onError={() => setFailed(true)}
						/>
					</ScrollView>
				)}

				{loading && !failed ? (
					<View
						pointerEvents='none'
						style={{
							position: "absolute",
							top: insets.top + 60,
							left: 0,
							right: 0,
							bottom: 0,
							alignItems: "center",
							justifyContent: "center",
						}}>
						<ActivityIndicator color={pdf ? "#8E8E93" : "#FFFFFF"} />
					</View>
				) : null}
			</View>
		</Modal>
	);
}
