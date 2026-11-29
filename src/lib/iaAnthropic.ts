import "server-only";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ErreurIA, type ContenuSource, type Effort } from "./iaCommun";

const MODELE = "claude-opus-5-5";

/** Au-delà de cette taille, le PDF passe par l'API Files (référence par identifiant) plutôt que dans le corps de la requête. */
const SEUIL_API_FILES = 20 * 1024 * 1024;

export const anthropicConfigure = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/** Convertit une erreur du SDK en erreur affichable (à relancer par l'appelant). */
function traduireErreur(e: unknown): unknown {
  if (e instanceof ErreurIA) return e;
  if (e instanceof Anthropic.RateLimitError) return new ErreurIA("Service Claude saturé ou quota atteint, réessayez dans un instant", 429);
  if (e instanceof Anthropic.AuthenticationError) return new ErreurIA("Clé API Anthropic invalide", 500);
  if (e instanceof Anthropic.PermissionDeniedError) return new ErreurIA("Clé API Anthropic sans accès à ce modèle ou à cette fonction", 500);
  if (e instanceof Anthropic.BadRequestError) return new ErreurIA(`Requête refusée par l'API Claude : ${e.message}`, 400);
  if (e instanceof Anthropic.APIConnectionError) return new ErreurIA("Connexion à l'API Claude interrompue, réessayez", 504);
  if (e instanceof Anthropic.APIError) {
    if (e.status === 413) return new ErreurIA("Document trop volumineux pour l'API Claude : réduisez la résolution du scan ou découpez-le", 413);
    return new ErreurIA(`Erreur de l'API Claude (${e.status ?? "?"})`, 502);
  }
  return e;
}

/** Appel à Claude avec un document (facultatif) et une sortie structurée validée par Zod. */
export async function appelerAnthropic<S extends z.ZodType>(
  source: ContenuSource | null,
  systeme: string,
  consigne: string,
  schema: S,
  effort: Effort,
): Promise<z.infer<S>> {
  if (!anthropicConfigure()) throw new ErreurIA("Clé ANTHROPIC_API_KEY non configurée sur le serveur", 500);
  const client = new Anthropic();
  let fichierId: string | null = null;

  try {
    let bloc: Anthropic.Beta.BetaContentBlockParam | null = null;
    if (source?.type === "pdf") {
      if (source.octets.byteLength > SEUIL_API_FILES) {
        const depose = await client.files.upload({ file: await toFile(source.octets, "document.pdf", { type: "application/pdf" }) });
        fichierId = depose.id;
        bloc = { type: "document", title: source.titre, source: { type: "file", file_id: depose.id } };
      } else {
        bloc = {
          type: "document",
          title: source.titre,
          source: { type: "base64", media_type: "application/pdf", data: Buffer.from(source.octets).toString("base64") },
        };
      }
    } else if (source?.type === "image") {
      bloc = { type: "image", source: { type: "base64", media_type: source.mediaType, data: source.base64 } };
    } else if (source?.type === "texte") {
      bloc = { type: "document", title: source.titre, source: { type: "text", media_type: "text/plain", data: source.texte } };
    }

    // Flux : une analyse longue ne bute pas sur un délai HTTP ; finalMessage() renvoie la réponse complète.
    const reponse = await client.beta.messages
      .stream({
        model: MODELE,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: systeme,
        output_config: { effort, format: betaZodOutputFormat(schema) },
        messages: [{ role: "user", content: bloc ? [bloc, { type: "text", text: consigne }] : [{ type: "text", text: consigne }] }],
      })
      .finalMessage();

    if (reponse.stop_reason === "refusal") throw new ErreurIA("Claude a décliné la demande", 422);
    if (reponse.stop_reason === "max_tokens") throw new ErreurIA("Réponse tronquée : document trop long, découpez-le", 422);
    const sortie = reponse.parsed_output;
    if (!sortie) throw new ErreurIA("Réponse illisible, réessayez", 502);
    return sortie as z.infer<S>;
  } catch (e) {
    throw traduireErreur(e);
  } finally {
    if (fichierId) await client.files.delete(fichierId).catch(() => undefined);
  }
}
