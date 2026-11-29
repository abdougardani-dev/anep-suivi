/** Choix des modèles gratuits OpenRouter et lecture de leurs réponses (fonctions pures, testées). */

export const ROUTEUR_GRATUIT = "openrouter/free";
/** Longueur de réponse demandée : un bordereau de quelques centaines de lignes doit y tenir. */
export const SORTIE_MAX = 16000;

export interface ModeleCatalogue {
  id: string;
  context_length?: number | null;
  pricing?: { prompt?: string | number; completion?: string | number };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  supported_parameters?: string[];
  top_provider?: { max_completion_tokens?: number | null } | null;
}

const gratuit = (m: ModeleCatalogue) => m.id.endsWith(":free") && Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0;
export const accepte = (m: ModeleCatalogue, parametre: string) => (m.supported_parameters ?? []).includes(parametre);

/**
 * Modèles gratuits à essayer, du plus adapté au moins adapté : sortie structurée d'abord, puis plus grand contexte.
 * Les modèles trop limités (petit contexte, sortie courte) sont écartés ; le routeur gratuit ferme toujours la liste.
 */
export function choisirModelesGratuits(catalogue: ModeleCatalogue[], besoin: { image: boolean }, nombre = 3): string[] {
  const candidats = catalogue
    .filter(gratuit)
    .filter((m) => (m.architecture?.output_modalities ?? ["text"]).includes("text"))
    .filter((m) => !besoin.image || (m.architecture?.input_modalities ?? []).includes("image"))
    .filter((m) => (m.context_length ?? 0) >= 100_000)
    .filter((m) => (m.top_provider?.max_completion_tokens ?? SORTIE_MAX) >= SORTIE_MAX)
    .sort(
      (a, b) =>
        Number(accepte(b, "structured_outputs")) - Number(accepte(a, "structured_outputs")) || (b.context_length ?? 0) - (a.context_length ?? 0) || a.id.localeCompare(b.id),
    )
    .map((m) => m.id);
  return [...candidats.slice(0, Math.max(0, nombre - 1)), ROUTEUR_GRATUIT];
}

/** Extrait l'objet JSON d'une réponse, même entourée de texte ou d'un bloc ```json. */
export function extraireJson(texte: string): unknown {
  const brut = texte.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const bloc = /```(?:json)?\s*([\s\S]*?)```/i.exec(brut)?.[1] ?? brut;
  const debut = bloc.indexOf("{");
  const fin = bloc.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("aucun objet JSON dans la réponse");
  return JSON.parse(bloc.slice(debut, fin + 1));
}

