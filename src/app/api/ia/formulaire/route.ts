import { z } from "zod";
import { remplirFormulaire } from "@/lib/ia";
import { routeMarche } from "@/lib/routeIA";
import { SchemaRepere, SchemaSource, versContenu } from "@/lib/sourceIA";

export const maxDuration = 300;

const Corps = z.object({
  marcheId: z.string().uuid(),
  document: z.string().min(2).max(120),
  champs: z
    .array(
      z.object({
        cle: z.string().regex(/^[a-z_0-9]{1,60}$/),
        label: z.string().max(160),
        type: z.string().max(20).optional(),
        options: z.array(z.object({ valeur: z.string().max(120), label: z.string().max(120) })).max(40).optional(),
      }),
    )
    .min(1)
    .max(40),
  source: SchemaSource,
  repere: SchemaRepere,
});

/** Valeurs d'un formulaire lues dans un document scanné (ordre de service, PV, caution, avenant, décompte…). */
export async function POST(req: Request) {
  return routeMarche(req, Corps, (c, contexte) => remplirFormulaire(versContenu(c.source, c.document), contexte, c.document, c.champs, c.repere));
}
