import "server-only";
import { z } from "zod";
import { ErreurIA, type ContenuSource } from "./iaCommun";
import { accepte, choisirModelesGratuits, extraireJson, SORTIE_MAX, type ModeleCatalogue } from "./openrouterModeles";

/**
 * Appels à OpenRouter (API compatible OpenAI), par défaut sur les modèles gratuits.
 *
 * Modèles : OPENROUTER_MODELES (liste séparée par des virgules, essayés dans l'ordre) ; à défaut, les meilleurs
 * modèles « :free » du catalogue du moment, puis le routeur « openrouter/free ».
 * Les documents arrivent déjà préparés (texte ou images de pages) : aucun moteur PDF, gratuit ou payant, n'est sollicité.
 */

const BASE = (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
export const openRouterConfigure = () => Boolean(process.env.OPENROUTER_API_KEY);

// ---------------------------------------------------------------------------
// Choix des modèles
// ---------------------------------------------------------------------------

let cache: { date: number; modeles: ModeleCatalogue[] } | null = null;

async function catalogue(): Promise<ModeleCatalogue[]> {
  if (cache && Date.now() - cache.date < 3_600_000) return cache.modeles;
  try {
    const res = await fetch(`${BASE}/models`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(String(res.status));
    const json = (await res.json()) as { data?: ModeleCatalogue[] };
    cache = { date: Date.now(), modeles: json.data ?? [] };
    return cache.modeles;
  } catch {
    return cache?.modeles ?? []; // catalogue indisponible : le routeur gratuit suffit
  }
}

async function modelesPour(besoin: { image: boolean }): Promise<{ modeles: string[]; format: "json_schema" | "json_object" | null }> {
  const cat = await catalogue();
  const imposes = (process.env.OPENROUTER_MODELES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const modeles = imposes.length ? imposes : choisirModelesGratuits(cat, besoin);
  // Le format de réponse n'est demandé que si tous les modèles de la liste l'acceptent : sinon la requête échoue.
  const connus = modeles.map((id) => cat.find((m) => m.id === id));
  const tous = (p: string) => connus.every((m) => m && accepte(m, p));
  return { modeles, format: tous("structured_outputs") ? "json_schema" : tous("response_format") ? "json_object" : null };
}

// ---------------------------------------------------------------------------
// Appel
// ---------------------------------------------------------------------------

type Partie = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

interface Reponse {
  model?: string;
  error?: { code?: number | string; message?: string; metadata?: { error_type?: string; raw?: unknown } };
  choices?: {
    finish_reason?: string | null;
    error?: { code?: number | string; message?: string };
    message?: { content?: string | { type?: string; text?: string }[] | null };
  }[];
}

function erreurOpenRouter(statut: number, e: NonNullable<Reponse["error"]> | undefined): ErreurIA {
  const code = Number(e?.code) || statut;
  const detail = (e?.message ?? "").slice(0, 300);
  if (code === 401) return new ErreurIA("Clé OpenRouter invalide ou désactivée (OPENROUTER_API_KEY)", 500);
  if (code === 402) return new ErreurIA("Crédits OpenRouter insuffisants : un modèle payant a été demandé, ou le solde du compte est négatif", 402);
  if (code === 429) {
    return new ErreurIA(
      "Limite des modèles gratuits OpenRouter atteinte (20 requêtes par minute ; 50 par jour, ou 1000 par jour après 10 $ de crédits achetés). Réessayez plus tard.",
      429,
    );
  }
  if (code === 413) return new ErreurIA("Contenu trop volumineux pour OpenRouter : scannez moins de pages à la fois", 413);
  if (/data policy|privacy/i.test(detail)) {
    return new ErreurIA(
      "Aucun modèle gratuit autorisé par les réglages de confidentialité du compte OpenRouter : ouvrez openrouter.ai > Settings > Privacy et autorisez les modèles gratuits (leurs fournisseurs peuvent conserver ou réutiliser les données envoyées).",
      403,
    );
  }
  if (e?.metadata?.error_type === "context_length_exceeded" || /context length|too long|maximum context/i.test(detail)) {
    return new ErreurIA("Document trop long pour les modèles gratuits disponibles : découpez-le en plusieurs fichiers", 413);
  }
  if (code === 404 || code === 503) return new ErreurIA(`Aucun modèle gratuit OpenRouter disponible pour cette demande pour le moment${detail ? ` : ${detail}` : ""}`, 503);
  if (code === 408 || code === 504) return new ErreurIA("Délai dépassé côté OpenRouter, réessayez", 504);
  return new ErreurIA(`Erreur OpenRouter (${code})${detail ? ` : ${detail}` : ""}`, code === 400 || code === 403 ? code : 502);
}

export async function appelerOpenRouter<S extends z.ZodType>(
  source: ContenuSource | null,
  systeme: string,
  consigne: string,
  schema: S,
): Promise<z.infer<S>> {
  const cle = process.env.OPENROUTER_API_KEY;
  if (!cle) throw new ErreurIA("Clé OPENROUTER_API_KEY non configurée sur le serveur", 500);

  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _;
  const { modeles, format } = await modelesPour({ image: source?.type === "images" });

  const parties: Partie[] = [];
  let texteSource = "";
  if (source?.type === "images") {
    for (const i of source.images) parties.push({ type: "image_url", image_url: { url: `data:${i.mediaType};base64,${i.base64}` } });
  } else if (source?.type === "texte") {
    texteSource = `DOCUMENT « ${source.titre} »\n<document>\n${source.texte}\n</document>\n\n`;
  }
  parties.push({
    type: "text",
    text: `${texteSource}${consigne}

Réponds uniquement par un objet JSON conforme au schéma ci-dessous, sans texte avant ni après et sans bloc de code.
Schéma JSON :
${JSON.stringify(jsonSchema)}`,
  });

  const messages: { role: "system" | "user" | "assistant"; content: string | Partie[] }[] = [
    { role: "system", content: systeme },
    { role: "user", content: parties },
  ];

  let derniereErreur = "";
  // Deux essais : un modèle gratuit rend parfois un JSON incomplet ; le second essai lui signale le défaut.
  for (let essai = 0; essai < 2; essai++) {
    let res: Response;
    try {
      res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(280_000),
        body: JSON.stringify({
          models: modeles,
          messages,
          max_tokens: SORTIE_MAX,
          temperature: 0,
          ...(format === "json_schema"
            ? { response_format: { type: "json_schema", json_schema: { name: "reponse", strict: true, schema: jsonSchema } } }
            : format === "json_object"
              ? { response_format: { type: "json_object" } }
              : {}),
        }),
      });
    } catch (e) {
      const delai = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new ErreurIA(delai ? "Délai dépassé : le modèle gratuit n'a pas répondu à temps, réessayez" : "Connexion à OpenRouter interrompue, réessayez", 504);
    }

    const json = (await res.json().catch(() => null)) as Reponse | null;
    if (!res.ok || !json || json.error) throw erreurOpenRouter(res.status, json?.error);
    const choix = json.choices?.[0];
    if (!choix || choix.error) throw erreurOpenRouter(502, choix?.error);
    if (choix.finish_reason === "length") throw new ErreurIA("Réponse tronquée : document trop long, découpez-le", 422);
    if (choix.finish_reason === "content_filter") throw new ErreurIA("Le modèle a décliné la demande", 422);

    const contenu = choix.message?.content;
    const texte = typeof contenu === "string" ? contenu : (contenu ?? []).map((p) => p.text ?? "").join("");
    try {
      const valide = schema.safeParse(extraireJson(texte));
      if (valide.success) return valide.data;
      derniereErreur = valide.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")} : ${i.message}`)
        .join(" ; ");
    } catch (e) {
      derniereErreur = e instanceof Error ? e.message : String(e);
    }
    messages.push(
      { role: "assistant", content: texte.slice(0, 20_000) },
      { role: "user", content: `Ta réponse n'est pas un JSON conforme au schéma (${derniereErreur}). Renvoie uniquement l'objet JSON complet et corrigé.` },
    );
  }
  throw new ErreurIA(`Réponse du modèle gratuit inexploitable (${derniereErreur.slice(0, 200)}). Réessayez : un autre modèle peut être sélectionné.`, 502);
}
