import { z } from "zod";
import type { ContenuSource, TypeImage } from "./iaCommun";

/**
 * Contenu d'un document envoyé par le navigateur à une route d'IA : son texte, ou quelques pages en images
 * (URL de données JPEG, PNG ou WebP). Le fichier d'origine ne quitte pas le poste de l'utilisateur.
 */
export const SchemaSource = z.union([
  z.object({ texte: z.string().min(20).max(400_000) }),
  z.object({
    images: z
      .array(
        z
          .string()
          .max(3_400_000)
          .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
      )
      .min(1)
      .max(8),
  }),
]);

export const SchemaRepere = z.string().max(400).optional();

export function versContenu(source: z.infer<typeof SchemaSource>, titre: string): ContenuSource {
  if ("texte" in source) return { type: "texte", texte: source.texte, titre };
  return {
    type: "images",
    titre,
    images: source.images.map((url) => {
      const virgule = url.indexOf(",");
      return { mediaType: url.slice(5, url.indexOf(";")) as TypeImage, base64: url.slice(virgule + 1) };
    }),
  };
}
