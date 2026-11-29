import { z } from "zod";
import { proposerDocuments } from "@/lib/ia";
import { routeMarche } from "@/lib/routeIA";
import { SchemaRepere, SchemaSource, versContenu } from "@/lib/sourceIA";

export const maxDuration = 300;

const Corps = z.object({ marcheId: z.string().uuid(), source: SchemaSource, repere: SchemaRepere });

/** Documents à fournir exigés par une partie du CPS. */
export async function POST(req: Request) {
  return routeMarche(req, Corps, async (c, contexte) => ({
    documents: await proposerDocuments(
      versContenu(c.source, "CPS"),
      `${contexte}
Ce document est le CPS (cahier des prescriptions spéciales) du marché. Lis ses parties techniques et propose un document
à fournir par l'entreprise pour chaque exigence concrète (ex. « fournir la fiche technique », « soumettre à l'agrément »,
« PV d'essai », « note de calcul », « plans d'exécution »). Indique l'article du CPS quand il est identifiable.
Ignore les clauses purement administratives (pénalités, paiement, cautionnement) sauf si elles exigent un document technique.`,
      "high",
      c.repere,
    ),
  }));
}
