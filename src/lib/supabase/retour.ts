import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseServeur } from "./server";

/**
 * Retour d'un lien reçu par e-mail (confirmation d'adresse, réinitialisation du mot de passe) : ouvre la session
 * puis redirige vers `destination`. Deux formes de lien sont acceptées : `?code=` (lien par défaut de Supabase,
 * à ouvrir dans le navigateur qui a fait la demande) et `?token_hash=&type=` (modèle d'e-mail personnalisé,
 * valable depuis n'importe quel appareil). Lien invalide ou expiré : retour à la connexion avec un message.
 */
export async function retourAuth(request: Request, destination: string) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const jeton = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await supabaseServeur();

  let erreur = true;
  if (code) erreur = Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
  else if (jeton && type) erreur = Boolean((await supabase.auth.verifyOtp({ token_hash: jeton, type })).error);

  return NextResponse.redirect(new URL(erreur ? "/connexion?erreur=lien" : destination, url.origin));
}
