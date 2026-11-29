"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { messageAuth } from "@/lib/profil";
import { supabaseNavigateur } from "@/lib/supabase/client";
import { Champ, Erreur } from "./ui";

/** Choix d'un nouveau mot de passe pour le compte connecté (profil, ou retour d'un lien « mot de passe oublié »). */
export function FormulaireMotDePasse({ libelle = "Changer le mot de passe", principal = false, onSucces }: { libelle?: string; principal?: boolean; onSucces?: () => void }) {
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function changer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setInfo(null);
    if (nouveau !== confirmation) {
      setErreur("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    setEnvoi(true);
    try {
      const { error } = await supabaseNavigateur().auth.updateUser({ password: nouveau });
      if (error) throw error;
      setNouveau("");
      setConfirmation("");
      setInfo("Mot de passe modifié.");
      onSucces?.();
    } catch (err) {
      setErreur(messageAuth(err instanceof Error ? err.message : String(err)));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <>
      <Erreur message={erreur} />
      {info && (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-bleu/30 bg-bleu-pale px-3 py-2 text-sm text-bleu-texte">
          <Check size={15} /> {info}
        </p>
      )}
      <form onSubmit={changer} className="space-y-3">
        <Champ label="Nouveau mot de passe">
          <input className="champ" type="password" autoComplete="new-password" minLength={8} required value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
        </Champ>
        <Champ label="Confirmer le nouveau mot de passe">
          <input className="champ" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </Champ>
        <p className="text-xs text-slate-500">8 caractères au minimum.</p>
        <button className={principal ? "btn-primaire w-full" : "btn"} disabled={envoi || !nouveau}>
          {envoi ? "Modification…" : libelle}
        </button>
      </form>
    </>
  );
}
