import { z } from "zod";
import { lireBpde } from "@/lib/ia";
import { routeMarche } from "@/lib/routeIA";
import { SchemaRepere, SchemaSource, versContenu } from "@/lib/sourceIA";

export const maxDuration = 300;

const Corps = z.object({
  marcheId: z.string().uuid(),
  nature: z.enum(["bpde", "attachement"]).default("bpde"),
  source: SchemaSource,
  repere: SchemaRepere,
});

/** Lignes de prix lues dans un bordereau ou un attachement scanné (ou dans le contenu d'un classeur). */
export async function POST(req: Request) {
  return routeMarche(req, Corps, (c, contexte) => lireBpde(versContenu(c.source, c.nature === "bpde" ? "Bordereau des prix" : "Attachement"), contexte, c.nature, c.repere));
}
