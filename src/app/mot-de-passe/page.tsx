"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import logoAnep from "@/assets/logo-anep.png";
import { FormulaireMotDePasse } from "@/components/FormulaireMotDePasse";
import { supabaseNavigateur } from "@/lib/supabase/client";

/** Choix d'un nouveau mot de passe, à l'arrivée du lien « mot de passe oublié ». */
export default function NouveauMotDePasse() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let actif = true;
    supabaseNavigateur()
      .auth.getUser()
      .then(({ data }) => actif && setEmail(data.user?.email ?? null));
    return () => {
      actif = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="carte w-full max-w-sm p-6">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Image src={logoAnep} alt="ANEP" height={64} priority />
          <h1 className="text-lg font-semibold">Nouveau mot de passe</h1>
          {email && <p className="text-sm text-slate-600">Compte : {email}</p>}
        </div>
        {email === undefined && <p className="text-center text-sm text-slate-500">Chargement…</p>}
        {email === null && (
          <div className="space-y-3 text-sm text-slate-600">
            <p>Ce lien n&apos;est plus valable : demandez-en un nouveau depuis la page de connexion.</p>
            <Link href="/connexion" className="btn-primaire w-full">
              Retour à la connexion
            </Link>
          </div>
        )}
        {email && (
          <FormulaireMotDePasse
            libelle="Enregistrer le mot de passe"
            principal
            onSucces={() => {
              router.replace("/");
              router.refresh();
            }}
          />
        )}
      </div>
    </main>
  );
}
