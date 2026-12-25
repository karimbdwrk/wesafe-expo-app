import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { useRouter } from "expo-router";
import axios from "axios";
import { toast } from "sonner-native";
import { trackAuthActivity } from "../utils/trackAuthActivity";
import { SIGN_IN, SIGN_UP } from "../utils/activityEvents";
import { lockSensitive } from "../utils/sensitiveUnlock";

const { SUPABASE_URL, SUPABASE_API_KEY } = Constants.expoConfig.extra;

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
	const router = useRouter();

	const [user, setUser] = useState(null);
	const [justSignup, setJustSignup] = useState(false);
	const [role, setRole] = useState(null);
	const [isCandidate, setIsCandidate] = useState(null); // Ces états semblent être pour la redirection, pas pour le rôle direct
	const [isCompany, setIsCompany] = useState(null);
	const [accessToken, setAccessToken] = useState(null);
	const [loading, setLoading] = useState(true); // Vrai initialement
	const [userProfile, setUserProfile] = useState(null); // Pour les candidats
	const [userCompany, setUserCompany] = useState(null); // Pour les entreprises (l'objet complet de la compagnie)
	const [userTrainingCenter, setUserTrainingCenter] = useState(null); // Pour les centres de formation (+ leurs documents)
	const [userTrainer, setUserTrainer] = useState(null); // Candidat aussi formateur (+ documents, spécialités, centres)
	const [hasSubscription, setHasSubscription] = useState(false);

	useEffect(() => {
		console.warn("AuthContext - role changed:", role);
	}, [role]);

	const saveSession = async ({ access_token, refresh_token, user }) => {
		await SecureStore.setItemAsync("access_token", access_token);
		await SecureStore.setItemAsync("refresh_token", refresh_token);
		setAccessToken(access_token);
		setUser(user);
	};

	const getUserRole = async (userId, token) => {
		try {
			const profileRes = await axios.get(
				`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
						apikey: SUPABASE_API_KEY,
					},
				},
			);
			if (profileRes.data.length > 0) return "candidat";

			const companyRes = await axios.get(
				`${SUPABASE_URL}/rest/v1/companies?id=eq.${userId}`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
						apikey: SUPABASE_API_KEY,
					},
				},
			);
			if (companyRes.data.length > 0) return "pro";

			const centerRes = await axios.get(
				`${SUPABASE_URL}/rest/v1/training_centers?id=eq.${userId}&select=id`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
						apikey: SUPABASE_API_KEY,
					},
				},
			);
			if (centerRes.data.length > 0) return "center";

			return "unknown";
		} catch (err) {
			console.error("Erreur lors du check rôle:", err);
			return "error";
		}
	};

	const fetchProfileFromSession = async (userId, token) => {
		try {
			const res = await axios.get(
				`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=*`,
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						Authorization: `Bearer ${token}`,
					},
				},
			);
			if (res.data.length === 0) {
				console.warn("Profile not found for user:", userId);
				return null;
			}
			return res.data[0];
		} catch (error) {
			console.error("Error fetching profile from session:", error);
			return null;
		}
	};

	const fetchCompanyFromSession = async (userId, token) => {
		try {
			const res = await axios.get(
				`${SUPABASE_URL}/rest/v1/companies?id=eq.${userId}&select=*`,
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						Authorization: `Bearer ${token}`,
					},
				},
			);
			if (res.data.length === 0) {
				console.warn("Company not found for user:", userId);
				return null;
			}
			return res.data[0];
		} catch (error) {
			console.error("Error fetching company from session:", error);
			return null;
		}
	};

	// Centre de formation + ses documents légaux (NDA, K-bis, URSSAF, RC pro)
	const fetchTrainingCenterFromSession = async (userId, token) => {
		try {
			const res = await axios.get(
				`${SUPABASE_URL}/rest/v1/training_centers?id=eq.${userId}&select=*,training_center_documents(*)`,
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						Authorization: `Bearer ${token}`,
					},
				},
			);
			if (res.data.length === 0) {
				console.warn("Training center not found for user:", userId);
				return null;
			}
			return res.data[0];
		} catch (error) {
			console.error(
				"Error fetching training center from session:",
				error,
			);
			return null;
		}
	};

	const signIn = async (email, password) => {
		setLoading(true);
		try {
			const { data } = await axios.post(
				`${SUPABASE_URL}/auth/v1/token?grant_type=password`,
				{ email, password },
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						"Content-Type": "application/json",
					},
				},
			);

			await saveSession(data);

			await loadUserData(data.user.id, data.access_token);

			trackAuthActivity(data.user.id, data.access_token, SIGN_IN);
		} catch (err) {
			console.error(
				"Erreur connexion:",
				err?.response?.data || err.message,
			);
			throw err;
		} finally {
			setLoading(false);
		}
	};

	const signUp = async (
		email,
		password,
		// isCandidateFlag, isCompanyFlag
	) => {
		setLoading(true);
		try {
			const { data } = await axios.post(
				`${SUPABASE_URL}/auth/v1/signup`,
				{ email, password },
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						"Content-Type": "application/json",
					},
				},
			);
			if (data) {
				setUser(data.user);
				setAccessToken(data.access_token);
			}
			if (!data?.access_token || !data?.user?.id) {
				throw new Error("Inscription échouée ou données incomplètes.");
			}

			setJustSignup(true);

			await saveSession(data);

			await loadUserData(data.user.id, data.access_token);

			trackAuthActivity(data.user.id, data.access_token, SIGN_UP);

			// if (isCompanyFlag) {
			// 	router.replace("/createcompany");
			// } else if (isCandidateFlag) {
			// 	router.replace("/createprofile");
			// }
		} catch (error) {
			console.error(
				"Erreur lors de l'inscription :",
				error.response?.data || error.message,
			);
			throw error;
		} finally {
			setLoading(false); // Mettre loading à false à la fin du signup
		}
	};

	// Fiche formateur d'un candidat (rôle cumulable) : documents, vérifications
	// par catégorie et centres de rattachement. null si le candidat n'est pas formateur.
	const fetchTrainerFromSession = async (userId, token) => {
		try {
			const res = await axios.get(
				`${SUPABASE_URL}/rest/v1/trainers?id=eq.${userId}&select=*,trainer_documents(*),trainer_category_status(*),center_trainers(*,training_centers(id,name,city,logo_url,status))`,
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						Authorization: `Bearer ${token}`,
					},
				},
			);
			return res.data[0] || null;
		} catch (error) {
			console.error("Error fetching trainer from session:", error);
			return null;
		}
	};

	const signOut = async () => {
		lockSensitive(); // documents sensibles : pas d'accès hérité par le compte suivant
		await SecureStore.deleteItemAsync("access_token");
		await SecureStore.deleteItemAsync("refresh_token");
		setUser(null);
		setRole(null);
		setAccessToken(null);
		setUserProfile(null);
		setUserCompany(null);
		setUserTrainingCenter(null);
		setUserTrainer(null);
		setHasSubscription(false);
		setLoading(false);
		router.replace("/");
	};

	const refreshToken = async () => {
		const refresh_token = await SecureStore.getItemAsync("refresh_token");
		if (!refresh_token) throw new Error("No refresh token found");

		const { data } = await axios.post(
			`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
			{ refresh_token },
			{
				headers: {
					apikey: SUPABASE_API_KEY,
					"Content-Type": "application/json",
				},
			},
		);

		await saveSession(data);
		return data.access_token;
	};

	const buildQueryString = (column, value) => {
		return `${column}=eq.${value}`;
	};

	// --- NOUVEAU: Fonction pour charger toutes les données de l'utilisateur ---
	const loadUserData = async (userId, token) => {
		if (!userId || !token) {
			console.warn("loadUserData called without userId or token.");
			setUser(null);
			setRole(null);
			setUserProfile(null);
			setUserCompany(null);
			setUserTrainingCenter(null);
			setUserTrainer(null);
			setHasSubscription(false);
			return;
		}

		try {
			// 1. Obtenir le rôle
			const detectedRole = await getUserRole(userId, token);
			setRole(detectedRole);

			// 2. Récupérer le profil ou l'entreprise en fonction du rôle
			if (detectedRole === "candidat") {
				const profile = await fetchProfileFromSession(userId, token);
				setUserProfile(profile);
				setUserCompany(null);
				setUserTrainingCenter(null); // S'assurer que l'autre est null
				setUserTrainer(
					profile
						? await fetchTrainerFromSession(userId, token)
						: null,
				);
				if (profile) {
					setIsCandidate(true); // Pour la redirection si nécessaire
					setIsCompany(false);
				}
			} else if (detectedRole === "pro") {
				console.warn("iscompany in authcontext");
				const companyData = await fetchCompanyFromSession(
					userId,
					token,
				);
				setUserCompany(companyData); // Ceci est l'objet complet de la compagnie
				setUserProfile(null); // S'assurer que l'autre est null
				setUserTrainer(null);
				if (companyData) {
					setIsCompany(true); // Pour la redirection si nécessaire
					setIsCandidate(false);
					// Vérifier l'abonnement ici si companyData est disponible
					const hasSub = await checkSubscription(
						companyData.id,
						token,
					); // Passer l'accessToken
					setHasSubscription(hasSub);
				}
			} else if (detectedRole === "center") {
				const center = await fetchTrainingCenterFromSession(
					userId,
					token,
				);
				setUserTrainingCenter(center);
				setUserProfile(null);
				setUserTrainer(null);
				setUserCompany(null);
				setHasSubscription(false);
			} else {
				console.warn("Rôle utilisateur inconnu ou non géré.");
				setUserProfile(null);
				setUserCompany(null);
				setUserTrainingCenter(null);
				setUserTrainer(null);
				setHasSubscription(false);
			}
			setLoading(false);
		} catch (error) {
			console.error(
				"Erreur lors du chargement des données utilisateur:",
				error,
			);
			// Gérer les erreurs de chargement de données ici
		}
	};

	// --- Modifié: loadSession pour utiliser loadUserData ---
	const loadSession = async () => {
		setLoading(true); // Assurez-vous que loading est true au début
		const token = await SecureStore.getItemAsync("access_token");
		const refresh_token = await SecureStore.getItemAsync("refresh_token");

		if (token) {
			try {
				// Récupérer les données de l'utilisateur de base via l'API Supabase Auth
				const { data: userData } = await axios.get(
					`${SUPABASE_URL}/auth/v1/user`,
					{
						headers: {
							Authorization: `Bearer ${token}`,
							apikey: SUPABASE_API_KEY,
						},
					},
				);

				setUser(userData); // Définir l'utilisateur de base
				setAccessToken(token);

				// Charger toutes les données supplémentaires (rôle, profil/entreprise, abonnement)
				await loadUserData(userData.id, token);
			} catch (err) {
				const status = err.response?.status;
				if ((status === 401 || status === 403) && refresh_token) {
					try {
						const newAccessToken = await refreshToken();
						// Après refresh, recharger les données de l'utilisateur avec le nouveau token
						const { data: newUserData } = await axios.get(
							`${SUPABASE_URL}/auth/v1/user`,
							{
								headers: {
									Authorization: `Bearer ${newAccessToken}`,
									apikey: SUPABASE_API_KEY,
								},
							},
						);
						setUser(newUserData);
						setAccessToken(newAccessToken);
						await loadUserData(newUserData.id, newAccessToken);
					} catch (refreshErr) {
						// 400 = refresh token expiré ou invalide → nettoyage silencieux sans erreur
						if (refreshErr?.response?.status !== 400) {
							console.error(
								"Erreur lors du rafraîchissement du token:",
								refreshErr,
							);
						}
						await SecureStore.deleteItemAsync("access_token");
						await SecureStore.deleteItemAsync("refresh_token");
						setUser(null);
						setRole(null);
						setAccessToken(null);
						setUserProfile(null);
						setUserCompany(null);
						setUserTrainingCenter(null);
						setUserTrainer(null);
						setHasSubscription(false);
						setLoading(false);
					}
				} else {
					// Token invalide et pas de refresh possible → nettoyage silencieux
					await SecureStore.deleteItemAsync("access_token");
					await SecureStore.deleteItemAsync("refresh_token");
					setUser(null);
					setRole(null);
					setAccessToken(null);
					setUserProfile(null);
					setUserCompany(null);
					setUserTrainingCenter(null);
					setUserTrainer(null);
					setHasSubscription(false);
				}
			}
		} else {
			setUser(null); // Pas de token, pas d'utilisateur
			setRole(null);
			setUserProfile(null);
			setUserCompany(null);
			setUserTrainingCenter(null);
			setUserTrainer(null);
			setHasSubscription(false);
		}
		setLoading(false); // Le chargement est terminé
	};

	useEffect(() => {
		loadSession();
	}, []);

	// Session fermée ailleurs (ex. déconnexion sur le site, qui ferme toutes les
	// sessions du compte) ou compte désactivé (ex. démo désactivée par le super
	// admin : compte banni et sessions supprimées) : le jeton reste lisible par
	// PostgREST jusqu'à son expiration. On vérifie donc la session au retour au
	// premier plan et toutes les minutes tant que l'app est ouverte ; si elle
	// n'est plus valable, retour à la connexion.
	const tokenRef = useRef(null);
	tokenRef.current = accessToken;
	const checkingSessionRef = useRef(false);
	useEffect(() => {
		const isBanned = (u) => {
			if (!u?.banned_until) return false;
			const until = Date.parse(u.banned_until);
			return Number.isNaN(until) || until > Date.now();
		};
		const endSession = async () => {
			await signOut();
			toast.error("Session fermée", {
				description: "Vous avez été déconnecté. Reconnectez-vous pour continuer.",
			});
		};
		const verifySession = async () => {
			const token = tokenRef.current;
			if (!token || checkingSessionRef.current) return;
			checkingSessionRef.current = true;
			try {
				const { data } = await axios.get(`${SUPABASE_URL}/auth/v1/user`, {
					headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_API_KEY },
				});
				if (isBanned(data)) await endSession();
			} catch (err) {
				const status = err.response?.status;
				if (status !== 401 && status !== 403) return; // réseau ou serveur : on ne déconnecte pas
				try {
					const newAccessToken = await refreshToken();
					setAccessToken(newAccessToken);
				} catch (refreshErr) {
					const refreshStatus = refreshErr?.response?.status;
					// 4xx : jeton de rafraîchissement refusé (session supprimée, compte banni)
					if (refreshStatus >= 400 && refreshStatus < 500) await endSession();
				}
			} finally {
				checkingSessionRef.current = false;
			}
		};

		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") verifySession();
		});
		const interval = setInterval(() => {
			if (AppState.currentState === "active") verifySession();
		}, 60000);
		return () => {
			sub.remove();
			clearInterval(interval);
		};
	}, []);

	// --- Modifié: checkSubscription pour prendre company_id et token en arguments ---
	const checkSubscription = async (company_id, token) => {
		if (!company_id || !token) {
			console.warn(
				"checkSubscription called without company_id or token.",
			);
			return false;
		}
		try {
			const { data } = await axios.get(
				`${SUPABASE_URL}/rest/v1/subscriptions`,
				{
					headers: {
						apikey: SUPABASE_API_KEY,
						Authorization: `Bearer ${token}`,
					},
					params: {
						select: "*",
						order: "created_at.desc",
						company_id: `eq.${company_id}`, // Filtrer par company_id
						status: "in.(active,canceled)", // Filtrer par statut si RLS ne le fait pas déjà
					},
				},
			);

			if (data.length > 0) {
				const latestSubscription = data[0];
				// Vérifier si l'abonnement est actif (non annulé et période non expirée)
				const isActive =
					latestSubscription.status === "active" ||
					(latestSubscription.status === "canceled" &&
						new Date(latestSubscription.current_period_end) >
							new Date());
				setHasSubscription(isActive);
				return isActive;
			}
			return false;
		} catch (err) {
			console.error(
				"❌ Erreur lors de la vérification de l’abonnement :",
				err.message,
			);
			return false;
		}
	};

	const refreshUser = async () => {
		if (!user || !accessToken) {
			console.warn("refreshUser called but no user or token. Skipping.");
			return;
		}

		console.log("🔄 Refreshing user data…");

		await loadUserData(user.id, accessToken);
	};

	useEffect(() => {
		if (justSignup) {
			loadUserData(user.id, accessToken);
			setJustSignup(false);
		}
	}, [justSignup]);

	return (
		<AuthContext.Provider
			value={{
				accessToken,
				user,
				role,
				setRole,
				userProfile,
				userCompany,
				userTrainingCenter,
				userTrainer,
				isTrainer: !!userTrainer,
				accessToken,
				loading,
				signIn,
				signUp,
				signOut,
				refreshToken,
				loadUserData,
				loadSession,
				refreshUser,
				setJustSignup,
				checkSubscription,
				hasSubscription,
			}}>
			{children}
		</AuthContext.Provider>
	);
};

export const useAuth = () => useContext(AuthContext);
