import "server-only";
import { z } from "zod";
import { anthropicConfigure, appelerAnthropic } from "./iaAnthropic";
import { ErreurIA, type ContenuSource, type Effort } from "./iaCommun";
import { appelerOpenRouter, openRouterConfigure } from "./iaOpenRouter";
import type { PropositionDocument } from "./types";
import { decouperPdf, PAGES_PAR_LOT } from "./pdf";
import {
  PARAMETRES_CPS,
  SchemaBpdeIA,
  SchemaModeleIA,
  SchemaParametresIA,
  SchemaPropositions,
  versParametresCps,
  type BpdeIA,
  type ModeleIA,
  type ParametresCps,
} from "./schemasIA";
import { promptInterne, type DemandeModele } from "./modeles/prompt";

export { ErreurIA };
export type { ContenuSource, ParametresCps };

const SYSTEME = `Tu assistes un chargé de suivi des travaux d'un marché public de travaux de bâtiment.
Ta tâche : proposer la liste des documents que l'entreprise titulaire doit fournir (fiches techniques, notes de calcul,
plans d'exécution, méthodologies de mise en œuvre, procès-verbaux d'essais ou de contrôle, agréments et avis techniques,
garanties, échantillons, PV de réception de supports, etc.).

Règles :
- Ne propose que des documents justifiés par le texte fourni ou par la nature de la prestation. N'invente jamais une norme,
  un article ou une exigence ; si l'article du CPS n'est pas identifiable, mets article_cps à null.
- Un document par exigence concrète ; pas de doublon ; intitulés courts et précis, en français.
- Regroupe par prestation (ex. « Étanchéité », « Béton armé », « Plomberie »).
- Ce sont des suggestions qui seront relues par le chargé de suivi : reste factuel.`;

export type Fournisseur = "openrouter" | "anthropic";

/**
 * Fournisseur d'IA utilisé : IA_FOURNISSEUR s'il est renseigné, sinon OpenRouter (modèles gratuits) dès que sa clé
 * est présente, sinon Anthropic. null : aucune clé, fonctions d'IA inactives.
 */
export function fournisseurIA(): Fournisseur | null {
  const voulu = (process.env.IA_FOURNISSEUR ?? "").trim().toLowerCase();
  if (voulu === "openrouter") return openRouterConfigure() ? "openrouter" : null;
  if (voulu === "anthropic") return anthropicConfigure() ? "anthropic" : null;
  if (openRouterConfigure()) return "openrouter";
  if (anthropicConfigure()) return "anthropic";
  return null;
}

export const iaConfiguree = () => fournisseurIA() !== null;

/** Un PDF long est lu par lots de pages, en parallèle ; au-delà de 6 lots, l'analyse ne tient plus dans la durée d'une requête. */
const LOTS_MAX = 6;

/** Appel au fournisseur configuré, avec un document (facultatif) et une sortie structurée validée par Zod. */
function appelerModele<S extends z.ZodType>(source: ContenuSource | null, systeme: string, consigne: string, schema: S, effort: Effort): Promise<z.infer<S>> {
  const f = fournisseurIA();
  if (f === "openrouter") return appelerOpenRouter(source, systeme, consigne, schema);
  if (f === "anthropic") return appelerAnthropic(source, systeme, consigne, schema, effort);
  throw new ErreurIA("Aucune clé d'IA configurée sur le serveur (OPENROUTER_API_KEY ou ANTHROPIC_API_KEY)", 500);
}

/**
 * Applique un appel à la source, lot par lot si c'est un PDF long (voir decouperPdf).
 * `repere` précise au modèle quelles pages il a sous les yeux.
 */
async function parLots<T>(source: ContenuSource, appel: (source: ContenuSource, repere: string) => Promise<T>): Promise<T[]> {
  if (source.type !== "pdf") return [await appel(source, "")];
  const { pages, lots } = await decouperPdf(source.octets);
  if (lots.length === 1) return [await appel(source, "")];
  if (lots.length > LOTS_MAX) {
    throw new ErreurIA(`Document de ${pages} pages : au-delà de ${LOTS_MAX * PAGES_PAR_LOT} pages, découpez-le en plusieurs fichiers.`, 413);
  }
  return Promise.all(
    lots.map((lot) =>
      appel(
        { type: "pdf", octets: lot.octets, titre: `${source.titre} (pages ${lot.debut} à ${lot.fin})` },
        `\nCe fichier contient les pages ${lot.debut} à ${lot.fin} d'un document de ${pages} pages, lu en plusieurs parties : ne traite que ce qui figure dans ces pages.`,
      ),
    ),
  );
}

export async function proposerDocuments(
  source: ContenuSource,
  consigne: string,
  effort: "medium" | "high" = "medium",
): Promise<PropositionDocument[]> {
  const lots = await parLots(source, (s, repere) => appelerModele(s, SYSTEME, consigne + repere, SchemaPropositions, effort));
  const vus = new Set<string>();
  return lots
    .flatMap((l) => l.documents)
    .map((d) => ({
      nom: d.nom.trim(),
      prestation: d.prestation.trim(),
      article_cps: d.article_cps?.trim() || null,
      justification: d.justification.trim(),
    }))
    .filter((d) => {
      const cle = `${d.nom}|${d.prestation}`.toLowerCase();
      if (!d.nom || vus.has(cle)) return false;
      vus.add(cle);
      return true;
    });
}

// ---------------------------------------------------------------------------
// Paramètres du marché lus dans le CPS
// ---------------------------------------------------------------------------

const SYSTEME_PARAMETRES = `Tu lis le CPS (cahier des prescriptions spéciales) d'un marché public de travaux pour en extraire des paramètres
financiers et de délai. Règles strictes :
- Ne renseigne une valeur que si le CPS la fixe explicitement ; sinon ne la mentionne pas. Ne déduis jamais une valeur d'un texte
  réglementaire que le CPS se contente de citer (ex. « conformément au CCAG ») : signale-le dans remarques.
- Pour chaque valeur, donne l'article et une citation exacte et courte du CPS.
- Convertis dans l'unité demandée et signale toute conversion ou ambiguïté dans remarques.
- Pour la révision des prix, recopie la formule et liste les indices avec leur coefficient ; la partie fixe n'est pas un indice.

Paramètres recherchés et unités :
${Object.entries(PARAMETRES_CPS)
  .map(([cle, libelle]) => `- ${cle} : ${libelle}`)
  .join("\n")}`;

export async function extraireParametres(source: ContenuSource, contexte: string): Promise<ParametresCps> {
  const lots = await parLots(source, (s, repere) =>
    appelerModele(s, SYSTEME_PARAMETRES, `${contexte}\nExtrais les paramètres du marché à partir de ce CPS.${repere}`, SchemaParametresIA, "high"),
  );
  return versParametresCps(lots);
}

// ---------------------------------------------------------------------------
// Bordereau des prix lu dans un PDF, un scan, une photo ou un tableau mal structuré
// ---------------------------------------------------------------------------

const SYSTEME_BPDE = `Tu transcris le bordereau des prix - détail estimatif (BPDE) d'un marché public de travaux en lignes de données.
Règles strictes :
- Une ligne par prix : numéro, désignation, unité, quantité, prix unitaire hors taxes, prix total. Respecte l'ordre du document.
- Recopie les chiffres tels qu'ils sont écrits, convertis en nombres décimaux (« 1 234,50 » → 1234.5). Ne calcule, n'arrondis et ne
  corrige aucune valeur, même si quantité × prix unitaire ne donne pas le prix total : signale l'écart dans remarques.
- Une valeur absente ou illisible vaut null et est signalée dans remarques (numéro de prix concerné). Ne devine jamais un chiffre.
- Ignore les titres de chapitre, sous-totaux, reports, totaux, TVA et montants en lettres.
- Si le document n'est pas un bordereau des prix, renvoie une liste vide et dis-le dans remarques.`;

export async function lireBpde(source: ContenuSource, contexte: string): Promise<BpdeIA> {
  const lots = await parLots(source, (s, repere) =>
    appelerModele(s, SYSTEME_BPDE, `${contexte}\nTranscris les lignes de prix de ce bordereau.${repere}`, SchemaBpdeIA, "medium"),
  );
  return {
    lignes: lots.flatMap((l) => l.lignes).filter((l) => l.designation.trim()),
    remarques: [...new Set(lots.flatMap((l) => l.remarques.map((r) => r.trim())).filter(Boolean))],
  };
}

// ---------------------------------------------------------------------------
// Conception d'un modèle de document
// ---------------------------------------------------------------------------

const SYSTEME_MODELE = `Tu conçois des modèles de documents administratifs (décomptes, bordereaux d'envoi, notes et décisions,
courriers, procès-verbaux) pour le suivi de marchés publics de travaux. Les modèles sont remplis automatiquement par une
application à partir de balises entre accolades. Tu respectes strictement la syntaxe et le catalogue fournis, tu n'inventes
aucune référence juridique et tu restes sobre : le document doit pouvoir être signé tel quel après relecture.`;

export async function concevoirModele(d: DemandeModele): Promise<ModeleIA> {
  return appelerModele(null, SYSTEME_MODELE, promptInterne(d), SchemaModeleIA, "medium");
}
