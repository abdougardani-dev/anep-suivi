/** Types partagés par les fournisseurs d'IA (OpenRouter, Anthropic). */

export class ErreurIA extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export type TypeImage = "image/jpeg" | "image/png" | "image/webp";

/** Contenu d'un document préparé par le navigateur : son texte, ou ses pages en images. Aucun fichier n'est conservé. */
export type ContenuSource =
  | { type: "texte"; texte: string; titre: string }
  | { type: "images"; images: { base64: string; mediaType: TypeImage }[]; titre: string };

export type Effort = "medium" | "high";
