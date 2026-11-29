/** Types partagés par les fournisseurs d'IA (OpenRouter, Anthropic). */

export class ErreurIA extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export type ContenuSource =
  | { type: "pdf"; octets: Uint8Array; titre: string }
  | { type: "image"; base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp"; titre: string }
  | { type: "texte"; texte: string; titre: string };

export type Effort = "medium" | "high";
