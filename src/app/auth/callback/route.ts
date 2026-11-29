import { retourAuth } from "@/lib/supabase/retour";

/** Retour du lien de confirmation d'e-mail : ouvre la session et mène à l'accueil. */
export async function GET(request: Request) {
  return retourAuth(request, "/");
}
