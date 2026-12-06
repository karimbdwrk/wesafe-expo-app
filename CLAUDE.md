# CLAUDE.md — WeSafe Recruitment (app mobile)

App mobile de recrutement pour le secteur de la **sécurité privée** (agents de sécurité, SSIAP, cynophiles, etc.). Elle met en relation des **candidats** et des **entreprises (pros)**, de la publication d'offre jusqu'à la signature électronique du contrat.

- Nom store : « WeSafe Recruitment » — version `app.json` 2.0.1
- iOS `com.aizensecu.wesafeapp`, Android `com.aizensecu.wesafe`, EAS owner `wesafe`, slug `wesafeapp`
- Langue de l'UI, du code commenté et des commits : **français**

## Stack

- **Expo SDK 54** / React Native 0.81 / React 19, **expo-router 6** (routing fichier, `typedRoutes`)
- **Supabase** (projet `hzvbylhdptwgblpdondm`) : Auth, PostgREST, Realtime, Storage, Edge Functions
- UI : **gluestack-ui v3** (composants copiés dans `components/ui/`) + **NativeWind 4** / Tailwind 3, icônes `lucide-react-native`, police Inter
- Paiement : `@stripe/stripe-react-native` (PaymentSheet)
- Autres : expo-camera / react-native-vision-camera (QR, photos), expo-notifications (push), expo-print + expo-sharing (PDF), react-native-signature-canvas, react-native-gifted-charts, sonner-native + toasts gluestack
- Code applicatif en **JavaScript (`.jsx`/`.js`)** ; seuls quelques fichiers du template Expo sont en TS

## Commandes

```bash
npm start              # expo start (dev client requis : Stripe, vision-camera…)
npm run ios            # expo run:ios  (build natif local)
npm run android        # expo run:android
eas build -p ios|android --profile development|preview|production
```

Pas d'Expo Go : l'app utilise des modules natifs → **dev build** obligatoire. Aucun test ni linter configuré (le script `test` jest existe mais il n'y a pas de tests).

## Arborescence

```
app/                 Écrans (1 fichier = 1 route expo-router, navigation Stack)
  _layout.jsx        Providers + garde d'auth/redirections + deep links des notifs
  tabs/(tabs)/       Barre d'onglets : tab1 (Accueil, contenu selon rôle), tab2 (Toutes les offres)
components/          Composants métier (JobsList, JobCard, ApplyCard, MessageThread, HomePro, ProCardForm…)
components/ui/       Composants gluestack générés — ne pas modifier sauf besoin réel
context/             AuthContext, DataContext, NotificationsContext, ThemeContext, ImageContext
constants/           Référentiels métier (catégories, diplômes, certifications, cartes CNAPS, permis,
                     langues, régions, départements, salaires) + Colors.ts (tokens light/dark)
lib/supabase.js      createSupabaseClient(accessToken) — client supabase-js avec le JWT de l'utilisateur
services/            stripeApi.js (PaymentSheet + post last-minute), twilioApi.js (OTP SMS)
utils/               Push notifications, emails transactionnels, tracking d'activité
ACTIONS_UTILISATEUR.md  Inventaire détaillé des actions par écran et par rôle (à consulter pour le détail UI)
```

Alias d'import : `@/` → racine du projet (babel `module-resolver` + tsconfig).

## Architecture — points clés

### Auth & rôles (`context/AuthContext.js`)
- Auth faite **à la main en REST** (axios sur `/auth/v1/...`), pas via `supabase.auth`. Tokens stockés dans **expo-secure-store** (`access_token`, `refresh_token`), refresh sur 401/403 au démarrage.
- Rôle déduit des tables : ligne dans `profiles` → `"candidat"`, dans `companies` → `"pro"`, sinon `"unknown"` (→ `/finalizeregistration`). Les IDs `profiles.id` / `companies.id` = `auth.users.id`.
- Expose `user, role, userProfile, userCompany, accessToken, hasSubscription, signIn, signUp, signOut, refreshUser…`. Après une modif du profil/entreprise, appeler **`refreshUser()`**.
- Redirections centralisées dans `app/_layout.jsx` (non connecté → `/connexion`, connecté → `/tabs/(tabs)`).

### Accès aux données
Deux styles coexistent :
1. **`useDataContext()`** (`context/DataContext.js`) : wrapper axios PostgREST avec helpers génériques
   `getAll(table, select, filters, page, limit, order)` (filtres PostgREST bruts, ex. `"&status=eq.published"`, renvoie aussi le total via `content-range`), `getById`, `create`, `update(table, id, data)`, `remove`, plus des helpers métier (`applyToJob`, `selectApplication`, `refuseApplication`, `confirmApplication`, `updateApplicationStatus`, `archiveJob`, `toggleWishlistJob`, `createNotification`, `trackActivity`…).
2. **`createSupabaseClient(accessToken)`** pour Realtime, RPC, `functions.invoke` et Storage.

Préférer les helpers existants plutôt que de dupliquer des appels. Il n'y a **pas de migrations SQL dans ce repo** : schéma, RLS et Edge Functions vivent côté projet Supabase.

**Tables utilisées** : `profiles`, `companies`, `jobs`, `applications`, `application_status_events`, `contracts`, `wishlists`, `experiences`, `procards`, `user_diplomas`, `user_certifications`, `user_cnaps_cards`, `profilelist`, `messages`, `user_presence`, `notifications`, `support_conversations`, `support_messages`, `subscriptions`, `transactions`, `cities`, `contact_messages`, `user_activity`. RPC : `mark_all_notifications_as_read`.

**Edge Functions appelées** : auth/onboarding (`check-email-exists`, `send-signup-otp`, `verify-signup-otp`, `send-password-reset`, `send-candidate-welcome-email`, `send-company-validation-email`, `delete-account-notification`), téléphone (`send-phone-otp`, `verify-phone-otp` — Twilio Verify), QR (`generate-qr-token`, `verify-qr-token`), contrat (`send-contract-otp`, `verify-contract-otp`), emails (`send-application-email`, `send-application-selected-email`, `send-recruitment-status-email`, `send-job-confirmation-email`, `send-contact-email`, `send-subscription-confirmation-email`), paiement (`create-stripe-payment`, `create-subscription`, `cancel-subscription`, `post-last-minute-job`), push (`store-push-token`, `send-notification`).

**Services externes** : `geo.api.gouv.fr` (communes par code postal), `api-adresse.data.gouv.fr` (adresses), `restcountries.com` (nationalités), dashboard web Vercel (`WEBSITE_URL`) pour l'achat d'abonnements/crédits.

### Temps réel & notifications
- `NotificationsContext` : charge les 30 dernières `notifications` et s'abonne en Realtime au canal `user:<id>:notifications` (toast in-app + badge).
- Messagerie candidature/support (`components/MessageThread.jsx`) : Realtime sur `messages` / `support_messages` + **présence** via la table `user_presence` (upsert toutes les 3 s). La présence sert à décider s'il faut envoyer une notif push/email (pas de notif si le destinataire est déjà sur l'écran).
- Push Expo : token enregistré via `store-push-token` (`utils/pushNotifications.js`, `utils/storePushTokenDirectly.js`). Les données de notif (`entity_type` = `application` | `message` | `job`, `entity_id`, ou `screen`) pilotent le deep link dans `_layout.jsx` (y compris au cold start).
- Tracking : `trackActivity(event, metadata)` → table `user_activity`, constantes d'événements dans `utils/activityEvents.js`.

### Thème & styles
- `ThemeContext` (`colorMode` `"light"|"dark"`, défaut dark, persisté AsyncStorage `@wesafe_theme_mode`) → passé à `GluestackUIProvider`.
- Pattern dominant dans les écrans : `const isDark = colorMode === "dark"` puis styles inline avec les tokens `Colors.light.*` / `Colors.dark.*` (`constants/Colors.ts` : `text`, `background`, `cardBackground`, `tint`, `success`, `warning`, `danger`, `info`… avec variantes `70/50/20`). Réutiliser ces tokens plutôt que des couleurs en dur.
- Toasts : `useToast()` gluestack + `components/CustomToast.jsx` (ou `toast` de sonner-native).

## Fonctionnalités

### Commun
Connexion / inscription email (OTP email à 6 chiffres), mot de passe oublié, finalisation (choix candidat/entreprise), notifications (liste, tout marquer lu, deep link), paramètres (push, email, thème, suppression de compte), FAQ (`faq`, `faqpro`), contact support, chat support temps réel avec le superadmin (`SUPERADMIN_ID`), signature manuscrite (bucket `signatures`), signature de contrat par OTP + export PDF.

### Candidat
- Onboarding `createprofile` (identité, commune via code postal, taille/poids, permis, langues)
- Espace `account` : **QR code personnel** auto-renouvelé toutes les 30 s (scanné par les pros), avatar
- Profil `updateprofile` (dont vérification téléphone par SMS Twilio, ancien militaire)
- Documents : pièce d'identité (CNI/passeport recto-verso + nationalité), sécurité sociale (carte Vitale / attestation + numéro), documents pro `prodocs` (carte CNAPS, diplômes, certifications → validation par l'admin), cartes pro / diplôme SSIAP (`addprocard`, `procards`)
- CV / expériences (`curriculumvitae`)
- Recherche d'offres (accueil + `tab2`/`JobsList` avec filtres), offres **Last Minute**, détail `job`, wishlist, candidature
- Suivi des candidatures (`applications` → `application`) avec messagerie et contrat

### Pro (entreprise)
- Onboarding `createcompany` (nom, description, SIRET, KBIS) → entreprise validée par l'admin (`company_status` : `pending` → `active`/`verified`, ou `rejected`/`suspended`). Bouton flottant « + » de publication actif seulement si `active`.
- Dashboard `dashboard` + accueil `HomePro` (stats et graphiques par période)
- Publication d'offre **`postjob.jsx`** (formulaire multi-étapes, ~11 600 lignes : catégorie, lieu, contrat, horaires, diplômes/certifs/permis requis, salaire, avantages, brouillon). Option **Last Minute** : consomme 1 crédit (`companies.last_minute_credits`) ou paiement one-shot Stripe (`last_minute_oneshot`).
- Gestion des offres (`offers`, archivage), des candidatures (`applicationspro` → `application` : sélectionner / refuser / messagerie)
- Génération de contrat (`contractgeneration`) puis signature des deux côtés (`contract`)
- Scanner QR candidat (`scanner` → `verify-qr-token` → `profile`), répertoire de profils (`profilelist`) avec contact appel/SMS/WhatsApp/email
- Entreprise : `updatecompany`, `kbisdocumentverification`, tampon (`stamp` : traitement noir/transparent sur l'appareil via Skia — `lib/stampToBW.ts`, `lib/stampMatrix.ts`, `components/StampPreview.tsx`), logo
- Abonnements `subscription` / crédits `buycredits` : **l'achat se fait sur le dashboard web** (ouverture du navigateur avec les tokens dans le hash), résiliation via `cancel-subscription` depuis l'app

### Plans (`companies.subscription_status`)
| Plan | Prix | Principales features |
|---|---|---|
| `standard` | gratuit | 3 offres/mois, suivi candidatures |
| `standard_plus` | 19 €/mois · 199 €/an | 10 offres/mois, annonces prioritaires, messagerie candidatures, badge vérifié |
| `premium` | 25 €/mois · 249 €/an | illimité + génération de contrats + répertoire candidats |

Crédits Last Minute : pack 10 crédits = 30 €.

## Cycles de statut

- **Offre** (`jobs`) : `draft` → `published` → archivée (`archiveJob`)
- **Candidature** (`applications.current_status`, historisé dans `application_status_events`) :
  `applied` → `selected` | `rejected` → `contract_sent` → `contract_signed_candidate` → `contract_signed_pro` (→ `confirmed`)
- **Documents** (KBIS, identité, prodocs…) : `pending` → `verified` | `rejected`

## Conventions de code

- Indentation **tabulations**, guillemets doubles en JS, guillemets simples dans les attributs JSX (style Prettier existant)
- Composants fonctionnels + hooks ; écrans très volumineux et autonomes (styles inline, logique dans le fichier). Rester cohérent avec le fichier modifié plutôt que refactorer massivement.
- Messages utilisateur, libellés et commentaires en français
- Commits en **Conventional Commits, rédigés en français** : `feat(PostJob): ajouter …`, `fix(certifications): …`, `refactor(...)`
- Les listes métier (catégories, diplômes, certifications, permis…) sont dans `constants/` : les modifier là, jamais en dur dans un écran

## Fichiers legacy / à ne pas confondre
- `candidature-old.jsx`, `cv-old.jsx` : anciennes versions, non utilisées
- `addjob.jsx` / `newjob.jsx` / `CreateJobForm*.jsx` : anciens formulaires de publication — le flux actuel est **`postjob.jsx`**
- `testsheet.jsx`, `modal.tsx`, `lastminute.jsx` (quasi vide), `analytics.jsx` : écrans de test/placeholder
- `ACTIONS_UTILISATEUR.md` mentionne `monteucon.jsx`, qui n'existe plus

## Attention
- Config Supabase (URL + clé **anon**), `SUPERADMIN_ID` et `WEBSITE_URL` sont dans `app.json > extra` (lus via `Constants.expoConfig.extra`). L'URL Supabase et la clé anon sont aussi **dupliquées en dur** dans `services/*.js`.
- La clé Stripe publishable dans `app/_layout.jsx` est une clé **de test** (`pk_test_…`) — à vérifier avant toute release prod.
- Ne jamais committer les keystores (`*.jks`), certificats (`*.pem`) ni clés (`*.p8`, `*.p12`) — déjà dans `.gitignore`, présents en local à la racine.
- Les dossiers natifs `ios/` (`WeSafeRecruitment`) et `android/` sont versionnés (prebuild) : un changement de config `app.json` touchant au natif nécessite un `npx expo prebuild` ou une modif manuelle cohérente.
