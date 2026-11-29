import { NextResponse } from "next/server";
import { fournisseurIA } from "@/lib/ia";
import { supabaseServeur } from "@/lib/supabase/server";

/** Indique à l'interface si les fonctions d'IA sont activées (clé OpenRouter ou Anthropic renseignée côté serveur). */
export async function GET() {
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  const fournisseur = fournisseurIA();
  return NextResponse.json({ configuree: fournisseur !== null, fournisseur });
}
