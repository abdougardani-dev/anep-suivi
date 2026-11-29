"use client";
import type { User } from "@supabase/supabase-js";
import { Check, KeyRound, LogOut, Sparkles, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CLASSE_PAGE, EnTete } from "@/components/EnTete";
import { Champ, Erreur } from "@/components/ui";
import { formatDate } from "@/lib/calculs";
import { CHAMPS_PROFIL, initialesDe, lireProfil, messageAuth, type Profil } from "@/lib/profil";
import { supabaseNavigateur } from "@/lib/supabase/client";

const FOURNISSEURS: Record<string, string> = { openrouter: "OpenRouter (modèles gratuits par défaut)", anthropic: "Claude (API Anthropic)" };

function Confirmation({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-bleu/30 bg-bleu-pale px-3 py-2 text-sm text-bleu-texte">
      <Check size={15} /> {message}
    </p>
  );
}

export default function PageProfil() {
  const router = useRouter();
  const [utilisateur, setUtilisateur] = useState<User | null | undefined>(undefined);
  const [profil, setProfil] = useState<Profil>(lireProfil(null));
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [ia, setIa] = useState<{ configuree: boolean; fournisseur: string | null } | null>(null);
  const [compte, setCompte] = useState<{ marches: number; modeles: number } | null>(null);

  useEffect(() => {
    let actif = true;
    const sb = supabaseNavigateur();
    sb.auth.getUser().then(({ data, error }) => {
      if (!actif) return;
      setUtilisateur(data.user ?? null);
      if (data.user) setProfil(lireProfil(data.user.user_metadata));
      else if (error) setErreur(messageAuth(error.message));
    });
    fetch("/api/ia/etat")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => actif && j && setIa(j))
      .catch(() => undefined);
    Promise.all([sb.from("marches").select("id", { count: "exact", head: true }), sb.from("modeles").select("id", { count: "exact", head: true })]).then(
      ([m, mo]) => actif && !m.error && setCompte({ marches: m.count ?? 0, modeles: mo.error ? 0 : (mo.count ?? 0) }),
    );
    return () => {
      actif = false;
    };
  }, []);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    setInfo(null);
    try {
      const propre = Object.fromEntries(Object.entries(profil).map(([k, v]) => [k, v.trim()])) as unknown as Profil;
      const { data, error } = await supabaseNavigateur().auth.updateUser({ data: propre });
      if (error) throw error;
      setProfil(propre);
      if (data.user) setUtilisateur(data.user);
      setInfo("Profil enregistré.");
    } catch (err) {
      setErreur(messageAuth(err instanceof Error ? err.message : String(err)));
    } finally {
      setEnvoi(false);
    }
  }

  async function deconnexion() {
    await supabaseNavigateur().auth.signOut();
    router.replace("/connexion");
    router.refresh();
  }

  const email = utilisateur?.email ?? "";

  return (
    <>
      <EnTete />
      <main className={`${CLASSE_PAGE} space-y-6`}>
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-bleu text-xl font-semibold text-white" aria-hidden>
            {utilisateur ? initialesDe(profil, email) : <UserRound size={26} />}
          </span>
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Compte</p>
            <h1 className="truncate text-3xl font-semibold sm:text-4xl">{profil.nom || "Mon profil"}</h1>
            <p className="truncate text-sm text-slate-600">{[profil.fonction, profil.organisme].filter(Boolean).join(" · ") || email}</p>
          </div>
        </div>

        {utilisateur === undefined && !erreur && <p className="py-6 text-center text-sm text-slate-500">Chargement…</p>}
        {utilisateur === null && (
          <div className="carte p-5 text-sm">
            <Erreur message={erreur ?? "Session expirée."} />
            <Link href="/connexion" className="btn-primaire">
              Se reconnecter
            </Link>
          </div>
        )}

        {utilisateur && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section className="carte p-5 sm:p-6" aria-labelledby="titre-identite">
              <h2 id="titre-identite" className="mb-1 font-semibold">
                Identité
              </h2>
              <p className="mb-4 text-sm text-slate-600">
                Ces informations sont proposées par défaut dans les champs à saisir des documents générés (organisme, service, signataire, ville) ;
                elles restent modifiables à chaque génération.
              </p>
              <Erreur message={erreur} />
              <Confirmation message={info} />
              <form onSubmit={enregistrer} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CHAMPS_PROFIL.map((c) => (
                  <Champ key={c.cle} label={c.label}>
                    <input
                      className="champ"
                      type={c.type ?? "text"}
                      autoComplete={c.autoComplete}
                      maxLength={120}
                      value={profil[c.cle]}
                      onChange={(e) => setProfil({ ...profil, [c.cle]: e.target.value })}
                    />
                    {c.aide && <span className="mt-1 block text-xs text-slate-500">{c.aide}</span>}
                  </Champ>
                ))}
                <div className="flex justify-end sm:col-span-2">
                  <button className="btn-primaire" disabled={envoi}>
                    {envoi ? "Enregistrement…" : "Enregistrer le profil"}
                  </button>
                </div>
              </form>
            </section>

            <div className="space-y-6">
              <section className="carte p-5 sm:p-6" aria-labelledby="titre-compte">
                <h2 id="titre-compte" className="mb-3 font-semibold">
                  Compte
                </h2>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-slate-500">E-mail</dt>
                  <dd className="truncate font-medium">{email}</dd>
                  <dt className="text-slate-500">Créé le</dt>
                  <dd className="font-medium">{formatDate(utilisateur.created_at?.slice(0, 10))}</dd>
                  {utilisateur.last_sign_in_at && (
                    <>
                      <dt className="text-slate-500">Dernière connexion</dt>
                      <dd className="font-medium">{formatDate(utilisateur.last_sign_in_at.slice(0, 10))}</dd>
                    </>
                  )}
                  {compte && (
                    <>
                      <dt className="text-slate-500">Données</dt>
                      <dd className="font-medium">
                        {compte.marches} marché(s) · {compte.modeles} modèle(s)
                      </dd>
                    </>
                  )}
                  {ia && (
                    <>
                      <dt className="flex items-center gap-1 text-slate-500">
                        <Sparkles size={13} /> IA
                      </dt>
                      <dd className="font-medium">{ia.configuree ? (FOURNISSEURS[ia.fournisseur ?? ""] ?? "Activée") : "Non activée (clé absente du serveur)"}</dd>
                    </>
                  )}
                </dl>
                <button className="btn-danger mt-4" onClick={deconnexion}>
                  <LogOut size={15} /> Se déconnecter
                </button>
              </section>

              <MotDePasse />
            </div>
          </div>
        )}
      </main>
    </>
  );
}

function MotDePasse() {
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
    } catch (err) {
      setErreur(messageAuth(err instanceof Error ? err.message : String(err)));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section className="carte p-5 sm:p-6" aria-labelledby="titre-mdp">
      <h2 id="titre-mdp" className="mb-3 flex items-center gap-2 font-semibold">
        <KeyRound size={16} /> Mot de passe
      </h2>
      <Erreur message={erreur} />
      <Confirmation message={info} />
      <form onSubmit={changer} className="space-y-3">
        <Champ label="Nouveau mot de passe">
          <input className="champ" type="password" autoComplete="new-password" minLength={8} required value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
        </Champ>
        <Champ label="Confirmer le nouveau mot de passe">
          <input className="champ" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </Champ>
        <p className="text-xs text-slate-500">8 caractères au minimum.</p>
        <button className="btn" disabled={envoi || !nouveau}>
          {envoi ? "Modification…" : "Changer le mot de passe"}
        </button>
      </form>
    </section>
  );
}
