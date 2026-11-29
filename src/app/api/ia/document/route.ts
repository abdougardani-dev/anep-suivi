import { z } from "zod";
import { lireDocument } from "@/lib/ia";
import { routeMarche } from "@/lib/routeIA";
import { SchemaRepere, SchemaSource, versContenu } from "@/lib/sourceIA";

export const maxDuration = 300;

const Corps = z.object({ marcheId: z.string().uuid(), onglet: z.string().min(1).max(60), source: SchemaSource, repere: SchemaRepere });

/** Contenu d'un document scanné (titre, date, résumé, texte), pour le conserver sans garder le fichier. */
export async function POST(req: Request) {
  return routeMarche(req, Corps, (c, contexte) => lireDocument(versContenu(c.source, "Document scanné"), contexte, c.onglet, c.repere));
}
