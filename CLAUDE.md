# CLAUDE.md — WeSafe Recruitment (app mobile)

App mobile de recrutement pour le secteur de la **sécurité privée** (agents de sécurité, SSIAP, cynophiles, etc.). Elle met en relation des **candidats** et des **entreprises (pros)**, de la publication d'offre jusqu'à la signature électronique du contrat.

- Nom store : « WeSafe Recruitment » — version `app.json` 2.1.6
- iOS `com.aizensecu.wesafeapp`, Android `com.aizensecu.wesafe`, EAS owner `wesafe`, slug `wesafeapp`
- Langue de l'UI, du code commenté et des commits : **français**

## Stack

- **Expo SDK 58** / React Native 0.88 / React 19.3, **expo-router 58** (routing fichier, `typedRoutes`) — **Node ≥ 22.13** requis (`nvm use 24`)
- **Supabase** (projet `hzvbylhdptwgblpdondm`) : Auth, PostgREST, Realtime, Storage, Edge Functions
- UI : **gluestack-ui v3** (composants copiés dans `components/ui/`) + **NativeWind 4** / Tailwind 3, icônes `lucide-react-native`, police Inter
- Paiement : **pas d'achat intégré ni de Stripe natif dans l'app** — l'achat est choisi dans l'app puis payé sur la page `/paiement-app` du site, ouverte dans une feuille de l'app (`utils/openCheckout.js`, Stripe côté site uniquement)
- Autres : expo-camera (QR, photos), expo-notifications (push), expo-print + expo-sharing (PDF), react-native-signature-canvas, react-native-gifted-charts, sonner-native + toasts gluestack
- Code applicatif en **JavaScript (`.jsx`/`.js`)** ; seuls quelques fichiers du template Expo sont en TS

## Commandes

```bash
npm start              # expo start (dev client requis : modules natifs)
npm run ios            # expo run:ios  (build natif local)
npm run android        # expo run:android
eas build -p ios|android --profile development|preview|production
```

Pas d'Expo Go : l'app utilise des modules natifs → **dev build** obligatoire. Aucun test ni linter configuré (le script `test` jest existe mais il n'y a pas de tests).

### Mises à jour OTA (EAS Update)

- `expo-updates` : au lancement, l'app télécharge en arrière-plan la dernière mise à jour JS de son canal ; elle s'applique au **lancement suivant** (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0` : aucun délai au démarrage). Seuls les builds compilés avec `expo-updates` (après le 21/12/2026) les reçoivent.
- **Nouvelle version sur les stores** : popup « Nouvelle version disponible » (`components/StoreUpdatePrompt.jsx`, monté dans `_layout.jsx`) quand la version installée (`expoConfig.version`) est inférieure à `app_release_config.latest_version` (« Plus tard » une fois par version), obligatoire sous `min_version` ; lien direct vers l'App Store / Google Play. Réglé par le super admin sur le site (`/dashboard/version-app`), une fois la version validée par Apple / Google (migration `20270203090000`).
- Publier une correction JS : `npm run update:prod -- -m "Message"` (= `eas update --channel production --environment production`), avec **Node ≥ 22.13** (`.nvmrc` = 24 ; sous Node 20 l'export Metro échoue).
- Canaux : `eas.json` (`development`, `preview`, `production`) ; un build hors EAS prend le canal `production` (en-tête `expo-channel-name` de `app.json`, recopié dans les fichiers natifs).
- **Version d'exécution = empreinte native** (`runtimeVersion.policy: fingerprint`) : une mise à jour n'atteint que les builds au natif identique (dossiers `android/` / `ios/`, modules natifs, config). Ajouter ou mettre à jour un module natif, une permission, la version d'Expo, ou changer la version dans les fichiers natifs → nouvelle empreinte → **nouveau build store** ; les anciens builds ne reçoivent plus les mises à jour publiées ensuite. Empreinte courante : `npx expo-updates runtimeversion:resolve --platform android|ios`.
- Dossiers natifs versionnés et retouchés à la main (proguard pdfbox, mémoire Kotlin, `PrivacyInfo.xcprivacy`) : **ne pas lancer `expo prebuild --clean`**. Une modif des sections `updates` / `runtimeVersion` de `app.json` se reporte à la main dans `AndroidManifest.xml` (+ `strings.xml` : `expo_runtime_version`) et `ios/WeSafeRecruitment/Supporting/Expo.plist` (faire un prebuild dans une copie pour voir les lignes exactes).
- Après l'ajout d'une dépendance native : `cd ios && LANG=en_US.UTF-8 pod install`, puis committer `Podfile.lock` et `project.pbxproj` (ce dernier entre dans l'empreinte : sinon le build ne correspond plus aux mises à jour publiées depuis le poste). `.fingerprintignore` exclut les fichiers que Xcode génère localement (ignorés par git) et `ios/Podfile.lock` : ses sommes de contrôle changent selon les versions de Ruby / CocoaPods, donc entre le poste et EAS (build refusé : « Runtime version … not equal »). Conséquence : un `pod update` seul ne change pas l'empreinte → faire un nouveau build store avant de publier une mise à jour qui en dépend.

## Arborescence

```
app/                 Écrans (1 fichier = 1 route expo-router, navigation Stack)
  _layout.jsx        Providers + garde d'auth/redirections + deep links des notifs
  tabs/(tabs)/       Barre d'onglets : tab1 (Accueil, contenu selon rôle), tab2 (Offres hors Last Minute),
                     tab3 (Last Minute) et tab4 (Formations) : candidats et entreprises, masqués pour les centres (`hiddenRoutes`)
components/          Composants métier (JobsList, JobCard, ApplyCard, MessageThread, HomePro, ProCardForm…)
components/ui/       Composants gluestack générés — ne pas modifier sauf besoin réel
context/             AuthContext, DataContext, NotificationsContext, ThemeContext, ImageContext
constants/           Référentiels métier (catégories, diplômes, certifications, cartes CNAPS, permis,
                     langues, régions, départements, salaires) + Colors.ts (tokens light/dark)
lib/supabase.js      createSupabaseClient(accessToken) — client supabase-js avec le JWT de l'utilisateur
services/            twilioApi.js (OTP SMS)
utils/               Push notifications, emails transactionnels, tracking d'activité
supabase/migrations/ Migrations SQL des nouvelles features (centres de formation…), appliquées à la main
supabase/functions/  Edge Functions des nouvelles features (send-training-email), déployées à la main — `send-training-email` envoie aussi l'e-mail des crédits Last Minute offerts (notification `credits_gifted`, `_shared/credits-email.ts`)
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

Préférer les helpers existants plutôt que de dupliquer des appels. Le schéma historique (tables listées ci-dessous), ses RLS et les Edge Functions vivent **uniquement côté projet Supabase**, sans migration dans ce repo. Les **nouvelles** évolutions de schéma sont versionnées dans `supabase/migrations/` (à partir de la feature centres de formation) et s'appliquent à la main dans le SQL Editor : écrire des migrations idempotentes ou un correctif séparé, jamais réexécuter une migration déjà appliquée.

**Tables utilisées** : `profiles`, `companies`, `jobs`, `applications`, `application_status_events`, `contracts`, `wishlists`, `experiences`, `procards`, `user_diplomas`, `user_certifications`, `user_cnaps_cards`, `profilelist`, `messages`, `user_presence`, `notifications`, `support_conversations`, `support_messages`, `subscriptions`, `transactions`, `cities`, `contact_messages`, `user_activity`. RPC : `mark_all_notifications_as_read`.

**Edge Functions appelées** : auth/onboarding (`check-email-exists`, `send-signup-otp`, `verify-signup-otp`, `send-password-reset`, `send-candidate-welcome-email`, `send-company-validation-email`, `delete-account-notification`), téléphone (`send-phone-otp`, `verify-phone-otp` — Twilio Verify), QR (`generate-qr-token`, `verify-qr-token`), contrat (`send-contract-otp`, `verify-contract-otp`), emails (`send-application-email`, `send-recruitment-status-email`, `send-job-confirmation-email`, `send-contact-email`, `send-subscription-confirmation-email`), abonnement (`cancel-subscription`), push (`store-push-token`, `send-notification`).

**Services externes** : `geo.api.gouv.fr` (communes par code postal), `api-adresse.data.gouv.fr` (adresses), `restcountries.com` (nationalités), site/dashboard web `https://wesafeapp.fr` (`WEBSITE_URL`, projet `../wesafe-dashboard`, voir son `CLAUDE.md`) pour l'achat d'abonnements/crédits et la validation admin.

**Payer un achat** (formule entreprise / centre, crédits Last Minute pack ou à l'unité, sponsoring) : `openCheckout({ accessToken, refreshToken, params })` (`utils/openCheckout.js`) ouvre `/paiement-app?achat=abonnement|abonnement-centre|credits|sponsoring&…` du site dans une feuille (`WebBrowser.openAuthSessionAsync`, session éphémère sur iOS) ; la page lance directement le paiement Stripe (ou le changement d'offre si un abonnement est en cours) et rend la main par `wesafe-app://paiement?statut=ok|programme|annule`, qui ferme la feuille (lien ignoré par la navigation dans `app/+native-intent.tsx`) ; renvoie `paid` | `scheduled` | `cancelled`, puis `reloadAfterPayment(reload)` relit les données (le webhook Stripe arrive quelques secondes après). Ne jamais intégrer Stripe en natif ni masquer un achat à la validation des stores. **Ouvrir le site** : toujours via `openWebsite(accessToken, path, { refreshToken, returnTo, inApp })` (`utils/openWebsite.js` ; `inApp` = feuille de l'app, pour les factures et la gestion de l'abonnement). Seul l'access token part dans le hash (jamais le refresh token : le site ouvre sa propre session) ; `returnTo` = route de l'app rouverte par le bouton « Retourner dans l'app » du site (`wesafe-app://<route>`).

**Liens universels** (iOS `associatedDomains`, Android `intentFilters` dans `app.json`, reportés à la main dans `ios/WeSafeRecruitment/WeSafeRecruitment.entitlements` et `AndroidManifest.xml`) : `https://wesafeapp.fr/jobs/<id>` → `/job?id=`, `/formations/<id>` → `/training?id=`, `/formations?categorie=` → `/trainings?category=`. Traduction dans `app/+native-intent.tsx` ; fichiers de vérification servis par le dashboard (`/.well-known/…`, variables `APPLE_TEAM_ID` et `ANDROID_SHA256_CERT_FINGERPRINTS`). Nécessite un nouveau build natif. **Liens des emails** : tous les boutons pointent vers `https://wesafeapp.fr/go/<cible>[/<id>]` (`goLink()` de `supabase/functions/_shared/email.ts` ; cibles `candidature/<id>`, `candidatures`, `offre/<id>`, `offres`, `publier`, `documents`, `profil`, `abonnement`, `formations`, `formateur`, `notification/<id>`, `accueil`). App installée → écran `app/go/[...path].jsx` qui redirige selon le rôle (`utils/goLinks.js`, lien gardé pendant la connexion par `_layout.jsx`) ; sinon le site (`src/app/(main)/go/[...path]`, `src/lib/go-links.js`, connexion puis retour via `?next=`). Garder les deux tables de correspondance alignées.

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

Connexion / inscription email (OTP email à 6 chiffres), mot de passe oublié, finalisation (choix candidat/entreprise), notifications (liste, tout marquer lu, deep link), paramètres (push, email, thème, suppression de compte — centres : RPC `request_training_center_deletion()`, migration `20261218090000`), FAQ (`faq`, `faqpro`, `faqcenter`), contact support, chat support temps réel avec le superadmin (`SUPERADMIN_ID`), signature manuscrite (bucket `signatures`), signature de contrat par OTP + export PDF.

### Candidat

- Onboarding `createprofile` (identité, commune via code postal, taille/poids, permis, langues)
- Espace `account` : **QR code personnel** auto-renouvelé toutes les 30 s (scanné par les pros), avatar
- Profil `updateprofile` (dont vérification téléphone par SMS Twilio, ancien militaire)
- Documents : pièce d'identité (CNI/passeport recto-verso + nationalité), sécurité sociale (carte Vitale / attestation + numéro) — documents envoyés réaffichables par le titulaire après Face ID / empreinte / code du téléphone (`components/SensitiveDocuments.jsx`, `utils/sensitiveUnlock.js` : 5 min prolongées tant qu'un écran protégé est ouvert, contenu caché hors premier plan, reverrouillé après 30 s en arrière-plan et à la déconnexion ; URL signée 2 min, cache mémoire `expo-image` ; numéro masqué ; lecture de son dossier dans les buckets, migration `20270130090000`). Écrans entiers protégés par `withSensitiveGate()` (`components/SensitiveScreenGate.jsx`, écran monté seulement après le déverrouillage) : `contract`, `contractgeneration`, `prodocs`, et dès qu'un fichier existe `signature`, `stamp`, `kbisdocumentverification`, `trainingcenterdocuments`, `trainingcenterdocument`, messageries (`MessageThread` — candidatures et support — enveloppé dans `<SensitiveGate>`, `bookingchat` : messages chargés seulement après le déverrouillage), documents pro `prodocs` (carte CNAPS, diplômes, certifications, métiers → validation par l'admin ; remplace les anciens écrans `procards` / `addprocard`, supprimés)
- CV / expériences (`curriculumvitae`)
- **Remettre en ligne une offre archivée** = nouvelle publication (migration `20270209090000_job_republish_charges`) : 1 place du quota sur 30 jours et, pour une Last Minute, 1 nouveau crédit ; confirmations avant d'archiver et de remettre en ligne dans `job.jsx`, refus de la base (P0001) affiché tel quel.
- Recherche d'offres (accueil + `tab2`/`JobsList` avec filtres), offres **Last Minute**, détail `job`, wishlist, candidature
- Formations : onglet `tab4` (catalogue `TrainingsCatalog`), section d'accueil `TrainingsSuggestions` (sessions près de chez soi, bandeau « recyclage à prévoir » quand une carte CNAPS / SSIAP / SST expire sous 90 jours — `utils/candidateTrainings.js`, calculé dans l'app)
- Pages publiques d'une entreprise (`companyprofile?id=` : présentation + offres publiées, ouverte depuis la fiche offre) et d'un centre vérifié (`centerprofile?id=` : présentation, formations ouvertes via `fetchPublicTrainings({ centerId })`, contact, ouverte depuis la fiche formation) ; briques communes dans `components/OrganizationProfileKit.jsx`
- Suivi des candidatures (`applications` → `application`) avec messagerie et contrat
- **Lecture des profils** (migration `20261226090000`) : plus aucune lecture anonyme de `profiles`, `notifications`, `wishlists`, `procards`. Un profil est lisible par son titulaire, les admins, une entreprise en relation (candidature, contrat, `profilelist`, ou QR scanné < 24 h via `profile_view_grants` écrit par `verify-qr-token`) et un centre (inscrit, formateur rattaché/invité, candidat à une offre de formateur) : RPC `can_read_profile()`. Ajouter ici toute nouvelle relation qui doit voir un profil. Même règle pour `user_cnaps_cards`, `user_diplomas`, `user_certifications` et `experiences` (migration `20261227090000`) ; `newsletter_subscribers` n'est lisible que par les admins. `application_status_events` : lecture et ajout réservés aux parties de la candidature (`application_party()`, `updated_by` = rôle de l'auteur) et aux admins, sans modification ni suppression (migration `20261229090000`). `notifications` : un trigger renseigne `actor_id` = auteur connecté si vide (migration `20261228090000`), nécessaire aux insertions avec retour de ligne. Buckets `signatures`, `stamps` et `contracts` privés (migrations `20261230090000` règles de lecture via `storage_owner_visible()` / `application_party()`, `20261231090000` passage en privé) : les URLs enregistrées en base ne s'ouvrent plus directement, toujours afficher via `signedOrOriginal` / `withSignedUrls` (`utils/signedStorageUrl.js`, copie `wesafe-dashboard/src/lib/storage/signed-url.js`). Numéro de sécurité sociale (migration `20270101090000`) : table `profile_sensitive` (titulaire + admins) ; `profiles.social_security_number` reste écrivable mais un trigger déplace la valeur et vide la colonne ; l'entreprise ne le reçoit que dans `contracts.candidate_snapshot`, ajouté par trigger si le contrat correspond à une candidature (`contract_matches_application()`, aussi exigé à la création/modification d'un contrat).
- **Offres d'une entreprise bloquée ou supprimée** (migration `20270103090000`) : politique RLS *restrictive* sur la lecture de `jobs` (`can_view_company_job()`) : si `companies.company_status` vaut `suspended` ou `deleted`, l'offre n'est plus lisible que par l'entreprise, les admins et les candidats qui y ont postulé ; plus de nouvelle candidature (trigger `applications_block_closed_jobs`). Les offres ne sont pas modifiées : elles réapparaissent au déblocage / à la restauration (modération dans le dashboard, `/api/admin/accounts`).
- **Bac à sable de démo** (migrations `20270104090000_demo_sandbox` et `20270105090000_demo_sandbox_no_admin`) : les comptes et lignes de démo (seeds `supabase/seeds/demo_*.sql`) ont un id `de300000-…`. Politiques RLS *restrictives* (`demo_sandbox_read_*`, `demo_sandbox_write`) : un vrai utilisateur ne voit aucune donnée de démo, un compte de démo ne voit aucune vraie donnée ; les admins ne voient jamais la démo (migrations `20270105090000` et `20270106090000` : ni tables, ni notifications venant de la démo, ni messagerie support — fermée aux comptes démo —, ni file `admin_training_review_queue()`, désormais une enveloppe de `admin_training_review_queue_all()` sans les lignes de démo ; le site pilote la démo en service role), et aucun lien démo ↔ réel n'est accepté (candidature, réservation, répertoire, favori, rattachement, invitation hors `demo.…@wesafeapp.fr`). `demo_settings.enabled` : désactivée = données masquées et comptes bannis. `demo_reset()` remet le jeu d'origine (comptes Auth gardés, emails et mot de passe commun rétablis) ; `pg_cron` `demo-nightly-reset` chaque nuit si activée. `email_notifications` forcé à false pour la démo (trigger). Fonctions d'admin (`demo_status`, `demo_set_enabled`, `demo_set_password`, `demo_reset`) en service role, pilotées par `/dashboard/demo` du site. **`demo_seed()` est une copie des seeds : garder les deux alignés.** Toute nouvelle table liée à un utilisateur doit être ajoutée à l'isolation et à `demo_clear_data()`.
- **Relances des dossiers incomplets** (migration `20270119090000_onboarding_reminders`, tâche planifiée à part dans `20270119090100_onboarding_reminders_schedule.sql`) : comptes en attente (candidat `profile_status`, entreprise `company_status`, centre `status` = `pending`, hors démo) dont il manque des éléments — listes calculées en base par `onboarding_missing_items()` (miroir de `getProfileChecklist`, des champs / K-BIS de l'entreprise et des 4 documents du centre : garder aligné) — reçoivent une notification `onboarding_reminder` à J+2, J+7 et J+21 (cron quotidien `send_onboarding_reminders()`, au plus une par étape, 3 jours d'écart minimum, rien après 60 jours), journal `onboarding_reminder_log`. `metadata` : `items` (`label`, `state` missing | rejected | expired, `reason`), `screen` (écran de l'app à ouvrir, géré dans `notifications.jsx`, `_layout.jsx` et `goLinks.js`), `go` (cible `/go/…` de l'email). Email : `_shared/onboarding-email.ts` via `send-training-email`, appelée par les triggers pg_net de la migration `20270119090200` (pas de Database Webhooks sur ce projet ; secret `WEBHOOK_SECRET` non versionné). Déployer les Edge Functions avec la CLI depuis `wesafe-app` (`--workdir .`) : l'éditeur du site n'envoie pas `_shared`. Relance manuelle depuis le site : `admin_send_onboarding_reminder()` (service role), refusée moins d'une heure après la précédente relance du compte (migration `20270119090300`).
- **Newsletter ↔ Resend** (migration `20270121090000`, Edge Function `sync-newsletter-contact`) : chaque ajout / modification / suppression dans `newsletter_subscribers` (formulaire du site, page admin `/dashboard/newsletter`) crée, met à jour ou supprime le contact Resend (segment « Newsletter WeSafe », propriété `role`) par trigger pg_net (`WEBHOOK_SECRET`), avec la clé Resend `RESEND_CONTACTS_API_KEY` (« Full access » ; `RESEND_API_KEY` est limitée à l'envoi). Envoi de la newsletter par les Broadcasts de Resend (les Audiences de Resend sont dépréciées : segments). Désinscription par le lien d'un Broadcast ou contact supprimé dans Resend → webhook Resend (`contact.updated` / `contact.deleted`, secret `RESEND_WEBHOOK_SECRET`) → ligne supprimée. Reprise des abonnés existants : appel `{ "action": "backfill" }` (voir l'en-tête de la fonction). Inscription depuis les Paramètres de l'app et les Réglages du site : RPC `my_newsletter_subscription()` / `set_newsletter_subscription(boolean)` (migration `20270122090000`, adresse du compte connecté, profil `role` déduit du compte, comptes de démo refusés).
- **Encarts publicitaires** (migration `20270111090000_home_ads`) : carrousel 4:3 sous « Bonjour » sur l'accueil candidat (`components/HomeAdsCarousel.jsx`), publicités d'entreprises / centres gérées par le super admin sur le site (`/dashboard/publicites`, paiement hors app et hors site). Table `home_ads` fermée (service role) ; sélection par la RPC `candidate_home_ads()` (période en heure de Paris, départements ou rayon autour d'une ville, métiers `profiles.job_categories`, 5 au plus) ; affichages / clics par jour dans `home_ad_daily_stats` via `track_home_ad()` (comptes de démo ignorés) ; visuels dans le bucket public `home-ads`. Lien web (`expo-web-browser`) ou route de l'app (`app_route`, liste fermée dans `wesafe-dashboard/src/lib/home-ads.js` : garder les routes valides).
- **Profil public** (`profiles.is_public`, Paramètres > Confidentialité, désactivé par défaut) : page `wesafeapp.fr/profile/<id>` visible par tous, sans coordonnées, via la RPC `public_candidate_profile()` (migration `20261217090000`) ; sinon page réservée aux pros/centres en relation
- Profil **débutant** (`profiles.is_beginner`, « Je débute dans la sécurité » dans `createprofile` / `updateprofile` / `prodocs`) : vérifié sans document pro, peut réserver des formations, **ne peut pas postuler** (bloqué dans `job.jsx` et par trigger sur `applications`, migration `20261214090000`) ; carte « Démarrer dans la sécurité » sur l'accueil (`BEGINNER_TRAINING_CATEGORIES`, `utils/profileCompletion.js`)

### Pro (entreprise)

- Onboarding `createcompany` (nom, description, SIRET, KBIS) → entreprise validée par l'admin (`company_status` : `pending` → `active`/`verified`, ou `rejected`/`suspended`). Bouton flottant « + » de publication actif seulement si `active`.
- Dashboard `dashboard` + accueil `HomePro` (stats et graphiques par période)
- Publication d'offre **`postjob.jsx`** (~5 700 lignes, 5 étapes puis récapitulatif : 1 le poste — intitulé, catégorie, Last Minute ; 2 lieu et dates — lieu, contrat, dates ou vacations ; 3 horaires et salaire ; 4 description et profil — description, diplômes, certifications ; 5 exigences et avantages, facultatif ; récapitulatif avec « Modifier » par étape qui rouvre l'étape puis ramène au récapitulatif ; tout est revérifié avant publication, l'erreur fait défiler jusqu'à sa section). Option **Last Minute** : consomme 1 crédit (registre `credit_grants` / `credit_transactions`, migration `20270205090000_credit_ledger` ; un jeton unique par crédit `credit_tokens` — uuid + code `LM-XXXX-XXXX`, statut available / used (offre) / expired / revoked / refunded / adjusted —, migration `20270206090000_credit_tokens` : le jeton qui expire le plus tôt part en premier ; `companies.last_minute_credits` = solde recalculé par la base, non modifiable par le client) ; sans crédit, la publication est bloquée et renvoie vers l'achat de crédits (site web). Règles en base (migration `20270115090000`) : crédit débité à la première publication en Last Minute (`jobs.last_minute_charged`, journal `transactions`, refus P0001 sans crédit ; serveur et admins exemptés), crédits non modifiables à la hausse par l'entreprise ; visibilité via le champ calculé `is_listed` (Last Minute listée 7 jours après sa création et jusqu'au jour de début, heure de Paris), à filtrer (`&is_listed=is.true`) dans toute liste publique d'offres. Journal `transactions` (migration `20270116090000`) : RLS active, lecture par l'entreprise concernée et les admins, écriture serveur uniquement (service role). Messagerie des candidatures `messages` (migration `20270118090000`) : lecture et envoi réservés aux deux parties de la candidature (`application_party()`) et aux admins, seul `is_read` modifiable (par le destinataire), aucune suppression côté client. Sponsoring d'une offre : priorité de tri dans les listes ; la fiche `job` du propriétaire ouvre le choix de la durée (`components/SponsorSheet.jsx`, prix de la grille) puis le paiement `openCheckout` (`achat=sponsoring`).
- Gestion des offres (`offers`, archivage), des candidatures (`applicationspro` → `application` : sélectionner / refuser / messagerie)
- Génération de contrat (`contractgeneration` : 5 étapes — le contrat, le poste, horaires, rémunération avec estimation du brut, équipement et clauses — puis récapitulatif avec « Modifier » par étape, tout revérifié avant la génération) puis signature des deux côtés (`contract`)
- Scanner QR candidat (`scanner` → `verify-qr-token` → `profile`), répertoire de profils (`profilelist`) avec contact appel/SMS/WhatsApp/email
- Entreprise : `updatecompany`, `kbisdocumentverification`, tampon (`stamp` : traitement noir/transparent sur l'appareil via Skia — `lib/stampToBW.ts`, `lib/stampMatrix.ts`, `components/StampPreview.tsx`), logo
- Abonnements `subscription` / crédits `buycredits` (pack ou à l'unité) : formule ou quantité choisie dans l'app, **paiement sur la page `/paiement-app` du site dans une feuille de l'app** (`openCheckout`), factures et gestion via `openWebsite(..., { inApp: true })`, résiliation via `cancel-subscription` depuis l'app. Abonnement en cours (renouvellement / fin, résiliation, `checkSubscription`, e-mail de confirmation) lu dans **`company_subscriptions`** (tenue par le webhook du site : `billing_cycle`, `cancel_at_period_end`, `cancel_at`, migration `20270208090000`), présentée par `utils/companySubscription.js` (`subscriptionView`, `isSubscriptionActive`) ; l'ancienne table `subscriptions` et l'ancienne Edge Function `stripe-webhook` qui la remplit ne sont plus lues. `buycredits` affiche aussi le solde détaillé (lots `credit_grants` : origine, reste, échéance) et l'historique (`credit_transactions`). Notification `credits_gifted` (crédits offerts par l'équipe, `metadata.go = credits`) → `buycredits`, dans la liste et au clic sur le push

### Plans (`companies.subscription_status`)

**Prix et quotas : jamais en dur.** Grille lue sur le site par `utils/billingPlans.js` (`GET <WEBSITE_URL>/api/billing/plans`, `loadBillingGrid()` / hook `useBillingGrid()`), avec repli sur la copie embarquée `constants/billingPlans.json` (`STATIC_GRID`, régénérée par `npm run sync:plans` dans wesafe-dashboard ; source unique `wesafe-dashboard/src/lib/billing/plans.ts`). Prix **HT** affichés en grand, TTC en dessous (`htLabel`, `ttcLabel`, TVA 20 %). `utils/companyPlan.js` et `constants/centerPlans.js` lisent cette grille.

| Plan            | Prix HT             | Principales features                                                                 |
| --------------- | ------------------- | ------------------------------------------------------------------------------------ |
| `standard`      | gratuit             | 3 offres / 30 j, suivi candidatures                                                  |
| `standard_plus` | 39 €/mois · 390 €/an | 10 offres / 30 j, annonces prioritaires, messagerie candidats, répertoire, support prioritaire |
| `premium`       | 79 €/mois · 790 €/an | illimité, contrats, annonces en tête, 5 crédits Last Minute / mois (non cumulables)  |

Crédits Last Minute : 6 € HT l'unité ou pack de 10 à 50 € HT, valables 12 mois. **Badge « Entreprise vérifiée » / « Centre vérifié » = compte validé, quelle que soit la formule** : `isVerifiedCompany(company)` (`company_status = active`) et `isVerifiedCenter(center)` (`status = verified`) de `components/VerifiedBadge.jsx` (`<VerifiedBadge verified kind="company|center" />`) ; les requêtes qui affichent le badge lisent donc `company_status` / `status`.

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
- Ne jamais committer les keystores (`*.jks`), certificats (`*.pem`) ni clés (`*.p8`, `*.p12`) — déjà dans `.gitignore`, présents en local à la racine.
- Les dossiers natifs `ios/` (`WeSafeRecruitment`) et `android/` sont versionnés (prebuild) : un changement de config `app.json` touchant au natif nécessite un `npx expo prebuild` ou une modif manuelle cohérente.

## Feature : Centres de formation, formations et formateurs

> Statut : **en conception** (décisions validées, rien d'implémenté). Le schéma SQL, les RLS et le back-office admin vivent côté Supabase / dashboard web, pas dans ce repo.

### Contexte

Extension du SaaS WESAFE Recruitment (marketplace recrutement sécurité privée SSIAP/APS) pour ajouter un troisième type d'acteur : les centres de formation, qui proposent des formations dispensées par des formateurs qui leur sont rattachés.

### Rôles (décision : rôle déduit des tables, comme l'existant)

| Ligne dans…        | Rôle       | Cumulable ?                                   |
| ------------------ | ---------- | --------------------------------------------- |
| `profiles`         | `candidat` | oui, avec formateur                           |
| `trainers`         | formateur  | oui : s'ajoute au rôle candidat (`isTrainer`) |
| `companies`        | `pro`      | non, exclusif                                 |
| `training_centers` | `center`   | non, exclusif                                 |

- `AuthContext` : `role` reste le rôle principal (`candidat` | `pro` | `center` | `unknown`) ; ajouter `isTrainer` + `userTrainer` (et `userTrainingCenter` pour les centres). `refreshUser()` recharge le tout.
- Un formateur est aussi candidat (agent de sécurité qui cherche du travail, y compris dans un centre). Pas de bascule de rôle : interface candidat + un **« Espace formateur »** (documents, centres, formations assignées) accessible depuis le compte.
- Le rôle formateur n'est **pas** une entrée de `CATEGORY`.

### Règles métier

- Un centre de formation est un type de compte au même niveau qu'une entreprise de sécurité.
- **Le formateur s'inscrit lui-même** (« Je suis aussi formateur ») et peut exister sans centre. Il est **rattaché** à un ou **plusieurs centres**, par invitation du centre ou par recrutement (offre « Formateur … »).
- **Seul un formateur rattaché (actif) à un centre peut être assigné aux formations de ce centre.**
- Un formateur est vérifié **par catégorie de formation** (vérifié SSIAP mais pas encore APS, par ex.).
- Une formation n'est **visible publiquement** que si le centre est vérifié ET tous les formateurs assignés sont vérifiés pour la catégorie de la formation. **Assigner un formateur est facultatif** : une formation sans formateur assigné reste publiable (le centre peut gérer ses formateurs en interne, hors de l'app). Cette règle est appliquée **en base** (vue/RPC + RLS), pas seulement dans l'app.
- Documents expirés (URSSAF > 6 mois, carte CNAPS échue…) → repassent « à renouveler » → les formations concernées sont dépubliées automatiquement (tâche planifiée côté serveur).
- Vérification des documents manuelle par un admin WESAFE, même logique que la vérification CNAPS des agents (réutiliser le flow).
- Pas de double envoi (migration `20261222090000`) : la pièce d'identité du formateur est celle du profil candidat (`profiles.id_verification_status`, `trainer_identity_verified()`), et les documents marqués `shared` dans `TRAINER_DOC_TYPES` (carte CNAPS de formateur, attestation de formation de formateur) sont envoyés une seule fois pour toutes les spécialités (`category_code` NULL, forcé par trigger). **Spécialités groupées** (migration `20270113090000`) : les catégories aux justificatifs identiques (SST + MAC SST, TFP / MAC / modules APS, PSE1 + PSE2) forment une seule spécialité côté formateur (`TRAINER_SPECIALTY_GROUPS` dans `constants/trainingRequirements.js`, miroir de la table `trainer_specialty_groups`) : pièces rangées sous la catégorie de tête (trigger), une ligne `trainer_category_status` par catégorie, la décision de l'admin recopiée sur tout le groupe, une seule ligne dans la file de validation et une seule notification.
- Statuts : réutiliser les valeurs existantes `pending` → `verified` | `rejected` (pas `en_attente` / `vérifié`).

### Réservation

- **Réservée aux candidats** (un pro ou un centre ne réserve pas).
- **Paiement directement au centre** pour l'instant : aucun paiement dans l'app ni via le site (les financements CPF / France Travail se gèrent avec le centre).
- Statuts de réservation : `pending` → `confirmed` | `cancelled` (confirmation/refus par le centre), avec gestion des places disponibles.
- **Suivi du règlement** (migration `20270112090000`, déclaratif) : le centre renseigne `training_bookings.payment_status` (`unpaid` → `funding_pending` | `funding_refused` | `partially_paid` | `paid` | `funded`), `payment_method` (`self`, `cpf`, `france_travail`, `opco`, `employer`, `region`, `other`, obligatoire hors `unpaid`) et `payment_note` (visible du candidat), sur une inscription en attente ou confirmée ; le candidat ne peut rien modifier (trigger `payment_guard`). Chaque changement est historisé dans `training_booking_payment_events` (lecture : candidat, centre) et notifie le candidat (`training_booking_update`, `metadata.kind = "payment"` → email via `send-training-email`). UI : `components/BookingPayment.jsx` (feuille du centre dans `CenterBookingsList`, résumé + historique dans `CandidateBookingsList`), libellés dans `constants/trainingCatalog.js` (`PAYMENT_STATUS`, `PAYMENT_METHODS`).

### Modèle de données (à créer côté Supabase)

**`training_centers`** — id = `auth.users.id`, nom, SIRET, NDA, coordonnées, statut de vérification global, `subscription_status`.
Documents génériques à vérifier une seule fois (pas par formation), dans **`training_center_documents`** (type `nda` | `kbis` | `urssaf` | `rc_pro`, fichier, statut, date d'émission/expiration) :

- NDA (numéro de déclaration d'activité)
- K-bis (extrait RCS)
- Attestation de vigilance URSSAF (< 6 mois)
- Attestation d'assurance RC professionnelle

**`trainers`** — id = `auth.users.id` (même compte que le profil candidat), statut de la pièce d'identité. **Pas de `center_id`** : le rattachement passe par la table de liaison.

**`center_trainers`** — liaison centre ↔ formateur (n-n), statut `invited` | `active` | `ended`.

**`trainer_documents`** — formateur, type de document, catégorie de formation concernée, fichier, statut, expiration.

**`trainer_category_status`** — formateur × catégorie → statut de vérification.

**`trainings`** (catalogue) — `center_id`, catégorie de formation, sessions (dates), lieu, places, prix (indicatif, payé au centre), prérequis, statut `draft` | `published`. Documents formateur requis = dérivés de la catégorie.

**`training_trainers`** — liaison formation ↔ formateurs assignés.

**`training_bookings`** — formation/session, candidat, statut, date.

**Référentiel `constants/trainingRequirements.js`** — mapping catégorie de formation → documents requis niveau centre + niveau formateur. Source : liste officielle fournie par l'utilisateur, couvrant :

- CNAPS surveillance/gardiennage (TFP APS, MAC APS, modules complémentaires)
- CNAPS agents armés (catégorie D, armes à feu)
- CNAPS spécialités (cynophile, détection explosifs, vidéoprotection/OVP, télésurveillance, sûreté aéroportuaire)
- CNAPS autres activités (protection physique, recherches privées, transport de fonds, dirigeants, ASTP)
- Sécurité incendie (SSIAP 1/2/3, EPI/ESI/évacuation/extincteurs)
- Secourisme (SST, MAC SST, PRAP, PSC1, PSE1/PSE2, formateur de formateurs SST)
- Autres (habilitation électrique, travail en hauteur/ATEX/risque chimique, médiation, ASVP)

Documents génériques centre (reviennent sur presque toutes les catégories) : NDA, K-bis, attestation vigilance URSSAF, attestation RC pro.
Documents spécifiques formateur : varient fortement par catégorie — carte pro CNAPS de formateur (mention formation aux activités privées de sécurité), attestations de formation de formateur, diplômes/certificats RNCP ou justificatif d'expérience selon la spécialité, monitorats spécifiques (armes, tir, mordant canin), certificats SST/PRAP/PSC1/PSE propres au secourisme.

`CATEGORY` (qualifications métier des offres) reste distinct de `trainingRequirements` — ne pas les fusionner.

### Flow applicatif

1. **Centre** : inscription (3e choix dans `finalizeregistration`) → upload des 4 documents génériques → vérification admin.
2. **Formateur** : un candidat s'inscrit comme formateur → pièce d'identité + documents par catégorie → `pending` → validation admin → `verified` pour la catégorie.
3. **Rattachement** : le centre invite un formateur (email envoyé par `send-training-email`) ou le recrute via une offre « Formateur … » : flux dédié `trainer_job_offers` / `trainer_job_applications`, indépendant des tables historiques `jobs` / `applications` ; candidat retenu → rattachement automatique (`center_trainers`, source `recruitment`).
4. **Catalogue** : le centre crée une formation → l'app affiche les documents formateur requis selon la catégorie → assignation de formateurs rattachés.
5. **Publication** : visible publiquement uniquement si centre + tous formateurs assignés (s'il y en a) sont vérifiés pour la catégorie.
6. **Réservation** : un candidat réserve une session → le centre confirme ou refuse → paiement au centre.

### Abonnements centres (`training_centers.subscription_status`, achat sur le dashboard web)

Limite sur les **sessions publiées simultanément**, jamais sur les réservations (le paiement étant hors app, plafonner les réservations pousserait à les faire hors app).

| Plan              | Prix                 | Principales features                                                                                               |
| ----------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `center_standard` | gratuit              | 3 sessions actives, 3 formateurs rattachés, 3 offres de formateur / 30 j glissants, réservations illimitées, badge « Centre vérifié » une fois validé |
| `center_plus`     | 29 € HT/mois · 290 € HT/an | 15 sessions, 15 formateurs, 10 offres de formateur / 30 j, statistiques d'activité, messagerie inscrits, liste d'émargement PDF, rappels J-7/J-1 |
| `center_premium`  | 59 € HT/mois · 590 € HT/an | illimité (dont offres de formateur) + recyclages ciblés + mise en avant dans les résultats                         |

Quotas de toutes les formules (entreprises et centres) dans la table **`plan_limits`** (migration `20270204090000_plan_limits`, valeurs = grille `wesafe-dashboard/src/lib/billing/plans.ts`, source unique des prix et quotas) ; le quota d'offres des entreprises (3 / 10 / illimité sur 30 jours) est appliqué en base par le trigger `job_quota` (journal `job_publications`, RPC `company_job_quota()`, refus P0001 « Limite de votre abonnement : … »).

Implémenté (phase 7) : limites appliquées **en base** par triggers (sessions actives, formateurs rattachés, invitations, quota d'offres de formateur publiées sur 30 jours glissants — 3 / 10 / illimité, journal `trainer_job_offer_publications`, migration `20261221090000` ; message « Limite de votre abonnement : … » reconnu par `utils/planLimitToast.js`), RPC `center_subscription_usage()`, rappels J-7/J-1 (cron `remind-training-sessions`, Plus/Premium), centres Premium en tête du catalogue, statistiques d'activité sur l'accueil centre réservées à Plus/Premium (`centerHasStats`, `components/HomeChartsCenter.jsx`, contrôle côté app uniquement), écran `centersubscription` (référentiel `constants/centerPlans.js`, achat via `utils/openWebsite.js` → `/dashboard/abonnement-centre` : Stripe Checkout + portail dédié côté dashboard, suivi dans `training_center_billing` / `training_center_transactions`, migration `20261212090000`). Messagerie (Plus/Premium, `centerHasMessaging`) : conversation centre ↔ inscrit par réservation (`app/bookingchat.jsx`, table `training_booking_messages`, règles + notification `training_booking_message` en base, migration `20261219090000` ; le candidat écrit dès que son inscription est confirmée, avant il répond une fois que le centre a écrit, migration `20270114090000` ; accès candidat depuis la fiche formation et « Mes formations ») et chat de support (`components/SupportChatSheet.jsx` depuis `trainingcenter`, contrôle côté app). Liste d'émargement PDF d'une session (Plus/Premium, `centerHasAttendanceSheet`) : `utils/attendanceSheet.js` (HTML → expo-print dans `trainingsession`, copie `wesafe-dashboard/src/lib/training/attendance.js` imprimée par le navigateur). Recyclages ciblés (Premium) : consentement `profiles.recycling_alerts` (proposé coché à l'inscription dans `createprofile.jsx` et sur le site, modifiable dans les Paramètres), cron quotidien `send_recycling_alerts()` qui notifie (`training_recycling`) quand une carte CNAPS expire sous 6 mois, un SSIAP / SST / habilitation électrique sous 3 mois, et qu'une session d'un centre Premium est ouverte dans la **région** du candidat (ou à distance, département d'abord ; `department_region()`) ; une seule formation → centre et date dans le message, `metadata.training_id` ouvre `/training?id=`, sinon `/trainings?category=` ; journal `recycling_alert_log` (avec `training_ids` / `center_ids`), compteur anonyme du centre `center_recycling_alert_stats()`, affiché sous les statistiques de l'accueil centre (`RecyclingReach` de `HomeChartsCenter.jsx` : Premium, carte masquée si la RPC échoue ; invitation « Voir Premium » en Plus) (migrations `20261225090000`, `20270210090000`). Pas encore fait : écran de statistiques détaillées, crédits Mise en avant.

Option : crédits « Mise en avant » d'une session (ex. 5 crédits = 25 €), sur le modèle des crédits Last Minute. Prix à valider avec le marché.

**Recyclages ciblés (Premium)** : l'app connaît les échéances des cartes CNAPS / SSIAP / SST des candidats → notification « Votre MAC SST expire dans 2 mois : sessions près de chez vous », sessions Premium en tête. RGPD : opt-in candidat dans les paramètres, et **le centre ne voit jamais la liste des candidats concernés** (c'est l'app qui notifie).

### Roadmap

| Phase                         | Contenu                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| 0. Base de données            | Tables, Storage, RLS, vue « formations publiques », `constants/trainingRequirements.js`             |
| 1. Rôle centre                | Détection AuthContext, finalisation, inscription centre, documents, accueil centre                  |
| 2. Formateur (rôle cumulable) | `isTrainer`, inscription formateur, Espace formateur, documents par catégorie, invitations          |
| 3. Catalogue                  | Création de formation, documents requis selon catégorie, assignation, « Mes formations »            |
| 4. Vérification admin (web)   | File de validation centres/formateurs, emails, expiration des documents                             |
| 5. Côté candidat              | Liste/fiche formations, réservation, « Mes réservations », notifications (`entity_type` `training`) |
| 6. Recrutement de formateurs  | Offres « Formateur … » (flux dédié, hors `jobs`), rattachement automatique du candidat retenu        |
| 7. Abonnement centre          | Plans, limites, achat web, contrôles dans l'app                                                     |

Ordre : 0 → 1 → 2 → 3 (brouillons) → 4 (débloque la publication) → 5 → 6 → 7. Les phases 1 à 3 peuvent partir en bêta avec validation manuelle dans Supabase en attendant le dashboard.
