import React from "react";
import {
	Building2,
	FileCheck,
	GraduationCap,
	CalendarCheck,
	Users,
	CreditCard,
	HelpCircle,
} from "lucide-react-native";

import FAQView from "@/components/FAQView";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/Colors";
import { centerPlanOf, euros, STATIC_GRID as G } from "@/utils/billingPlans";

// Chiffres tirés de la grille (copie embarquée de wesafe-dashboard/src/lib/billing/plans.ts), prix HT
const CP = centerPlanOf(G, "center_plus");
const CPR = centerPlanOf(G, "center_premium");
const CST = centerPlanOf(G, "center_standard");
const ht = (n) => `${euros(n)} HT`;

/** Centre d'aide des centres de formation (même présentation que faq / faqpro). */
const FAQCenterScreen = () => {
	const { isDark } = useTheme();
	const palette = isDark ? Colors.dark : Colors.light;

	const faqData = [
		{
			id: 1,
			category: "Compte centre",
			icon: Building2,
			questions: [
				{
					id: "account-1",
					question: "Comment créer un compte centre de formation ?",
					answer: "Créez votre compte avec votre e-mail professionnel, puis choisissez « Centre de formation » à l'étape de finalisation. Renseignez le nom, le SIRET, le numéro de déclaration d'activité (NDA) et les coordonnées de votre centre. Un compte centre ne peut pas être utilisé comme compte candidat ou entreprise.",
				},
				{
					id: "account-2",
					question: "Comment modifier les informations de mon centre ?",
					answer: "Touchez l'avatar de votre centre en haut de l'accueil pour ouvrir « Mon centre ». Vous y retrouvez votre logo, votre statut, vos documents, votre abonnement et vos informations légales.",
				},
				{
					id: "account-3",
					question: "Que signifient les statuts de mon centre ?",
					answer: "« En attente de validation » : votre dossier est en cours d'examen. « Centre vérifié » : vos formations peuvent être publiées. « Dossier refusé » : un document doit être corrigé, le motif vous est indiqué. « Compte suspendu » : vos formations ne sont plus visibles, contactez le support.",
				},
				{
					id: "account-4",
					question: "Comment supprimer le compte de mon centre ?",
					answer: "Depuis Mon centre > Paramètres, touchez « Supprimer le compte ». Vos formations ne sont plus visibles immédiatement et le compte est définitivement supprimé au bout de 30 jours.",
				},
			],
		},
		{
			id: 2,
			category: "Documents et vérification",
			icon: FileCheck,
			questions: [
				{
					id: "docs-1",
					question: "Quels documents dois-je fournir ?",
					answer: "Quatre documents, vérifiés une seule fois pour tout votre catalogue : la déclaration d'activité (NDA), un extrait K-bis, l'attestation de vigilance URSSAF de moins de 6 mois et l'attestation d'assurance RC professionnelle.",
				},
				{
					id: "docs-2",
					question: "Combien de temps prend la vérification ?",
					answer: "Chaque document est contrôlé manuellement par l'équipe WeSafe, généralement sous 24 à 48 heures ouvrées. Vous recevez une notification dès qu'un document est validé ou refusé.",
				},
				{
					id: "docs-3",
					question: "Que se passe-t-il quand un document expire ?",
					answer: "Un document expiré (par exemple une attestation URSSAF de plus de 6 mois) repasse « à renouveler » et vos formations sont automatiquement retirées du catalogue. Déposez le nouveau document depuis Mon centre > Documents légaux : elles redeviennent visibles une fois celui-ci validé.",
				},
			],
		},
		{
			id: 3,
			category: "Formations et sessions",
			icon: GraduationCap,
			questions: [
				{
					id: "trainings-1",
					question: "Comment publier une formation ?",
					answer: "Depuis l'accueil, ouvrez « Mes formations » puis créez une formation : catégorie, description, prérequis et prix indicatif. Ajoutez ensuite une ou plusieurs sessions (dates, lieu, nombre de places). Une formation peut être préparée en brouillon avant la validation de votre centre.",
				},
				{
					id: "trainings-2",
					question: "Quand ma formation est-elle visible par les candidats ?",
					answer: "Une formation publiée est visible dans le catalogue dès que votre centre est vérifié et que tous les formateurs qui y sont assignés sont vérifiés pour sa catégorie.",
				},
				{
					id: "trainings-3",
					question: "Combien de sessions puis-je publier ?",
					answer: "Cela dépend de votre offre : 3 sessions actives en même temps avec Standard, 15 avec Plus et un nombre illimité avec Premium. Le nombre de réservations n'est jamais limité.",
				},
			],
		},
		{
			id: 4,
			category: "Réservations",
			icon: CalendarCheck,
			questions: [
				{
					id: "bookings-1",
					question: "Comment gérer les demandes de réservation ?",
					answer: "Chaque demande arrive « en attente » avec une notification. Confirmez-la ou refusez-la depuis la liste des réservations : le candidat est prévenu et le nombre de places disponibles est mis à jour.",
				},
				{
					id: "bookings-2",
					question: "Puis-je voir le profil d'un candidat inscrit ?",
					answer: "Oui. Touchez le nom du candidat dans une demande de réservation pour ouvrir sa fiche : coordonnées, cartes professionnelles, diplômes, certifications et expériences.",
				},
				{
					id: "bookings-messages",
					question: "Puis-je écrire à mes inscrits ?",
					answer: "Oui, avec les offres Plus et Premium : touchez l'icône de message sur une réservation pour ouvrir la conversation (informations pratiques, documents à apporter, changement d'horaire…). Le candidat est notifié et peut vous répondre une fois que vous lui avez écrit.",
				},
				{
					id: "bookings-3",
					question: "Comment suis-je payé ?",
					answer: "Le paiement se fait directement entre le candidat et votre centre : WeSafe ne prend aucun paiement ni commission sur les formations. Les financements (CPF, France Travail…) se gèrent également avec votre centre. Le prix affiché est indicatif.",
				},
				{
					id: "bookings-4",
					question: "Les inscrits reçoivent-ils un rappel ?",
					answer: "Avec les offres Plus et Premium, vos inscrits confirmés reçoivent automatiquement un rappel 7 jours puis 1 jour avant le début de la session.",
				},
			],
		},
		{
			id: 5,
			category: "Formateurs",
			icon: Users,
			questions: [
				{
					id: "trainers-1",
					question: "Comment ajouter un formateur à mon équipe ?",
					answer: "Depuis Mon centre > Vos formateurs, invitez-le avec son adresse e-mail. Il reçoit une invitation et l'accepte depuis son Espace formateur dans l'app (il crée un profil candidat avec cette adresse s'il n'a pas encore de compte).",
				},
				{
					id: "trainers-2",
					question: "Dois-je obligatoirement assigner un formateur ?",
					answer: "Non, c'est facultatif : une formation sans formateur assigné peut être publiée. Si vous en assignez un, il doit être rattaché à votre centre et vérifié par WeSafe pour la catégorie de la formation.",
				},
				{
					id: "trainers-3",
					question: "Comment un formateur est-il vérifié ?",
					answer: "Le formateur dépose lui-même sa pièce d'identité et les documents demandés pour chaque catégorie (carte professionnelle de formateur, attestations, monitorats…). WeSafe les vérifie catégorie par catégorie : un formateur peut être vérifié en SSIAP sans l'être encore en APS.",
				},
				{
					id: "trainers-4",
					question: "Puis-je recruter des formateurs sur WeSafe ?",
					answer: "Oui, avec toutes les offres : publiez une offre « Formateur » et traitez les candidatures dans l'app. Le candidat retenu est automatiquement rattaché à votre centre. Vous pouvez publier 3 offres sur 30 jours glissants avec Standard, 10 avec Plus et autant que vous voulez avec Premium. Clôturer ou supprimer une offre ne libère pas de place : chaque publication compte pendant 30 jours.",
				},
			],
		},
		{
			id: 6,
			category: "Abonnement",
			icon: CreditCard,
			questions: [
				{
					id: "sub-1",
					question: "Quelles sont les offres disponibles ?",
					answer: `Prix hors taxes, TVA 20 % en sus. Standard (gratuit) : ${CST.maxActiveSessions} sessions actives, ${CST.maxTrainers} formateurs et ${CST.maxTrainerOffers30d} offres de formateur sur 30 jours. Plus (${ht(CP.monthlyHT)}/mois ou ${ht(CP.yearlyHT)}/an) : ${CP.maxActiveSessions} sessions, ${CP.maxTrainers} formateurs, ${CP.maxTrainerOffers30d} offres de formateur sur 30 jours, rappels aux inscrits, statistiques d'activité, messagerie avec les inscrits et avec le support WeSafe. Premium (${ht(CPR.monthlyHT)}/mois ou ${ht(CPR.yearlyHT)}/an) : sessions, formateurs et offres de formateur illimités, et mise en avant dans le catalogue. Le badge « Centre vérifié » est accordé à tout centre validé, quelle que soit son offre.`,
				},
				{
					id: "sub-2",
					question: "Comment souscrire, changer ou résilier mon offre ?",
					answer: "Depuis Mon centre > Abonnement, vous êtes redirigé vers wesafeapp.fr où se font le paiement, les changements d'offre et la résiliation. Une résiliation prend effet à la fin de la période en cours.",
				},
			],
		},
		{
			id: 7,
			category: "Assistance",
			icon: HelpCircle,
			questions: [
				{
					id: "support-1",
					question: "Comment contacter le support ?",
					answer: "Avec les offres Plus et Premium, discutez en direct avec l'équipe WeSafe depuis Mon centre > Messagerie de support. Avec toutes les offres, vous pouvez aussi nous écrire à support@wesafeapp.fr.",
				},
				{
					id: "support-2",
					question: "Mon centre n'est pas encore validé, que faire ?",
					answer: "Vérifiez que vos quatre documents ont bien été envoyés depuis Mon centre > Documents légaux et qu'aucun n'a été refusé. Si la validation dépasse 48 heures ouvrées, contactez-nous.",
				},
			],
		},
	];

	return (
		<FAQView
			palette={palette}
			data={faqData}
			intro='Les réponses aux questions les plus fréquentes sur votre centre, vos formations, vos réservations et vos formateurs.'
		/>
	);
};

export default FAQCenterScreen;
