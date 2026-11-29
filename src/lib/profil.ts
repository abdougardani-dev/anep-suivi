/** Profil de l'utilisateur : stocké dans les métadonnées du compte Supabase (aucune table dédiée). */

export interface Profil {
  nom: string;
  fonction: string;
  organisme: string;
  service: string;
  telephone: string;
  ville: string;
}

export const CHAMPS_PROFIL: { cle: keyof Profil; label: string; aide?: string; type?: "tel"; autoComplete?: string }[] = [
  { cle: "nom", label: "Nom et prénom", autoComplete: "name" },
  { cle: "fonction", label: "Fonction", aide: "ex. Chargé du suivi des travaux", autoComplete: "organization-title" },
  { cle: "organisme", label: "Organisme", aide: "en-tête des documents générés", autoComplete: "organization" },
  { cle: "service", label: "Direction / service" },
  { cle: "telephone", label: "Téléphone", type: "tel", autoComplete: "tel" },
  { cle: "ville", label: "Ville", aide: "pour « Fait à … »", autoComplete: "address-level2" },
];

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Lit le profil dans les métadonnées du compte (champs absents = chaînes vides). */
export function lireProfil(metadonnees: Record<string, unknown> | null | undefined): Profil {
  const m = metadonnees ?? {};
  return {
    nom: texte(m.nom) || texte(m.full_name) || texte(m.name),
    fonction: texte(m.fonction),
    organisme: texte(m.organisme),
    service: texte(m.service),
    telephone: texte(m.telephone),
    ville: texte(m.ville),
  };
}

/** Initiales affichées dans l'en-tête : celles du nom, à défaut les deux premières lettres de l'e-mail. */
export function initialesDe(profil: Pick<Profil, "nom">, email: string): string {
  const mots = profil.nom.split(/[\s-]+/).filter(Boolean);
  if (mots.length >= 2) return (mots[0][0] + mots[mots.length - 1][0]).toUpperCase();
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return email.slice(0, 2).toUpperCase();
}

/**
 * Valeurs proposées par défaut pour les champs à saisir des modèles de documents
 * (balises hors catalogue les plus courantes), d'après le profil.
 */
export function valeursPourModeles(p: Profil): Record<string, string> {
  const v: Record<string, string> = {
    organisme: p.organisme,
    service: p.service,
    direction: p.service,
    ville: p.ville,
    lieu: p.ville,
    signataire: p.nom,
    nom_signataire: p.nom,
    signataire_nom: p.nom,
    redacteur: p.nom,
    etabli_par: p.nom,
    expediteur: p.nom,
    fonction: p.fonction,
    fonction_signataire: p.fonction,
    signataire_fonction: p.fonction,
    qualite_signataire: p.fonction,
    telephone: p.telephone,
  };
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x));
}

/** Traduit les refus courants du service d'authentification. */
export function messageAuth(message: string): string {
  if (/different from the old password/i.test(message)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/at least (\d+) characters/i.test(message)) return `Mot de passe trop court (${/at least (\d+)/i.exec(message)![1]} caractères au minimum).`;
  if (/weak|pwned|easy to guess/i.test(message)) return "Mot de passe trop faible : choisissez-en un plus long, avec lettres, chiffres et symboles.";
  if (/reauthenticat|recent login|nonce/i.test(message)) return "Par sécurité, reconnectez-vous puis recommencez le changement de mot de passe.";
  if (/session.*(missing|expired)|jwt|not authenticated/i.test(message)) return "Session expirée, reconnectez-vous.";
  if (/rate limit|too many|only request this after/i.test(message)) return "Trop de demandes : patientez quelques minutes avant de recommencer.";
  if (/email.*not confirmed/i.test(message)) return "Adresse e-mail non confirmée : ouvrez le lien de confirmation reçu à l'inscription.";
  if (/invalid.*email|unable to validate email/i.test(message)) return "Adresse e-mail invalide.";
  return message;
}
