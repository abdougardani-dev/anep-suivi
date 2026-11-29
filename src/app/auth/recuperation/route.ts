import { retourAuth } from "@/lib/supabase/retour";

/** Retour du lien « mot de passe oublié » : ouvre la session et mène au choix du nouveau mot de passe. */
export async function GET(request: Request) {
  return retourAuth(request, "/mot-de-passe");
}
