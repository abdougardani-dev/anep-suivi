import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ErreurIA } from "./iaCommun";
import { supabaseServeur } from "./supabase/server";

/**
 * Socle des routes d'IA liées à un marché : utilisateur connecté, corps de requête valide, marché accessible
 * (la sécurité par ligne s'applique), erreurs renvoyées en JSON { erreur }.
 */
export async function routeMarche<S extends z.ZodType<{ marcheId: string }>>(
  req: Request,
  schema: S,
  traiter: (corps: z.infer<S>, contexte: string) => Promise<object>,
): Promise<NextResponse> {
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });

  const corps = schema.safeParse(await req.json().catch(() => null));
  if (!corps.success) return NextResponse.json({ erreur: "Requête invalide" }, { status: 400 });

  const { data: marche } = await supabase.from("marches").select("numero, objet").eq("id", corps.data.marcheId).maybeSingle();
  if (!marche) return NextResponse.json({ erreur: "Marché introuvable" }, { status: 404 });

  try {
    return NextResponse.json(await traiter(corps.data, `Marché ${marche.numero} : ${marche.objet}.`));
  } catch (e) {
    const err = e instanceof ErreurIA ? e : new ErreurIA("Erreur inattendue", 500);
    return NextResponse.json({ erreur: err.message }, { status: err.status });
  }
}
