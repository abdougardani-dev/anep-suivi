import { z } from "zod";
import { extraireParametres } from "@/lib/ia";
import { routeMarche } from "@/lib/routeIA";
import { SchemaRepere, SchemaSource, versContenu } from "@/lib/sourceIA";

export const maxDuration = 300;

const Corps = z.object({ marcheId: z.string().uuid(), source: SchemaSource, repere: SchemaRepere });

/** Paramètres lus dans une partie du CPS (les parties sont fusionnées par le navigateur). */
export async function POST(req: Request) {
  return routeMarche(req, Corps, async (c, contexte) => ({ lot: await extraireParametres(versContenu(c.source, "CPS"), contexte, c.repere) }));
}
