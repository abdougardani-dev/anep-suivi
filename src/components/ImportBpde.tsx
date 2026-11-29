"use client";
import { FileSpreadsheet, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { formatMontant, formatQte } from "@/lib/calculs";
import { inserer, supprimerParMarche } from "@/lib/donnees";
import { lireExcel, type LigneImportee, type ResultatImport } from "@/lib/excel";
import { extensionDe } from "@/lib/fichiers";
import { FORMATS_SCAN } from "@/lib/scan";
import { lireTableauScanne } from "@/lib/scanTableau";
import { Erreur, Modal } from "./ui";

const TABLEURS = ["xlsx", "xls", "xlsm", "csv", "ods"];
/** Écart entre le prix total écrit sur le bordereau et quantité × prix unitaire (erreur de lecture ou de calcul d'origine). */
function ecartMontant(l: LigneImportee): boolean {
  if (l.montant === null || l.prix_unitaire === null) return false;
  return Math.abs(l.montant - Math.round(l.quantite * l.prix_unitaire * 100) / 100) > 0.011;
}

/** Bouton + aperçu d'import du BPDE (remplace le BPDE existant) : Excel lu directement ; PDF, scan ou photo lus par l'IA. */
export function ImportBpde({ marcheId, nbExistant, onImporte }: { marcheId: string; nbExistant: number; onImporte: () => void }) {
  const entree = useRef<HTMLInputElement>(null);
  const [res, setRes] = useState<ResultatImport | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [etat, setEtat] = useState<string | null>(null);
  /** Classeur dont les en-têtes n'ont pas été reconnus : proposé à l'IA. */
  const [secours, setSecours] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const vide = (): ResultatImport => ({ lignes: [], feuille: "", colonnes: {}, avertissements: [] });

  /** Bordereau scanné (photos, PDF) ou classeur aux colonnes non reconnues : lu par l'IA, sans être déposé ni conservé. */
  async function lireAvecIA(fichiers: File[]) {
    setErreur(null);
    setSecours(null);
    try {
      setRes(await lireTableauScanne(marcheId, "bpde", fichiers, setEtat));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
      setRes(vide());
    } finally {
      setEtat(null);
    }
  }

  async function ouvrir(fichiers: File[]) {
    setErreur(null);
    setSecours(null);
    const f = fichiers[0];
    if (fichiers.length > 1 || !TABLEURS.includes(extensionDe(f.name))) return lireAvecIA(fichiers);
    try {
      setRes(await lireExcel(f));
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
      setSecours(f);
      setRes(vide());
    }
  }

  async function valider() {
    if (!res) return;
    setEnvoi(true);
    setErreur(null);
    try {
      if (nbExistant) await supprimerParMarche("bpde_lignes", marcheId);
      await inserer(
        "bpde_lignes",
        res.lignes.map((l, i) => ({
          marche_id: marcheId,
          ordre: i,
          numero: l.numero,
          designation: l.designation,
          unite: l.unite,
          quantite: l.quantite,
          prix_unitaire: l.prix_unitaire,
          montant_importe: l.montant,
        })),
      );
      setRes(null);
      onImporte();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setEnvoi(false);
    }
  }

  const total = res?.lignes.reduce((s, l) => s + l.quantite * (l.prix_unitaire ?? 0), 0) ?? 0;
  const nbEcarts = res?.lignes.filter(ecartMontant).length ?? 0;

  return (
    <>
      <button className="btn" onClick={() => entree.current?.click()} disabled={!!etat} title="Excel, ou scan du bordereau (photo, PDF) : le fichier est lu, pas conservé">
        {etat ? <Sparkles size={15} className="animate-pulse" /> : <FileSpreadsheet size={15} />} {etat ?? "Importer ou scanner le BPDE"}
      </button>
      <input
        ref={entree}
        type="file"
        multiple
        accept={`.xlsx,.xls,.xlsm,.csv,.ods,${FORMATS_SCAN}`}
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = "";
          if (f.length) ouvrir(f);
        }}
      />
      {res && (
        <Modal titre="Import du BPDE" ouvert onFermer={() => setRes(null)} large>
          <Erreur message={erreur} />
          {secours && (
            <p className="mb-3 text-sm text-slate-600">
              Les colonnes de ce classeur n&apos;ont pas été reconnues automatiquement.{" "}
              <button className="font-medium text-bleu-texte underline" onClick={() => lireAvecIA([secours])} disabled={!!etat}>
                {etat ?? "Faire lire le classeur par l'IA"}
              </button>
            </p>
          )}
          {res.lignes.length > 0 && (
            <>
              <p className="mb-2 text-sm text-slate-600">
                {res.feuille ? `Feuille « ${res.feuille} »` : "Bordereau lu par l'IA"} : {res.lignes.length} ligne(s), total HT {formatMontant(total)}.
                {nbExistant > 0 && <strong className="text-bleu-texte"> Le BPDE actuel ({nbExistant} lignes) sera remplacé.</strong>}
              </p>
              {res.colonnes.prix_unitaire === undefined && (
                <p className="mb-1 text-sm text-bleu-texte">• Pas de colonne « Prix unitaire » : les prix seront à saisir dans l&apos;onglet BPDE et prix.</p>
              )}
              {nbEcarts > 0 && (
                <p className="mb-1 text-sm text-rouge-fonce">
                  • {nbEcarts} ligne(s) dont le montant écrit diffère de quantité × prix unitaire (en rouge) : à vérifier sur le bordereau.
                </p>
              )}
              {res.avertissements.map((a) => (
                <p key={a} className="mb-1 text-sm text-bleu-texte">
                  • {a}
                </p>
              ))}
              <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-slate-200">
                <table className="tableau">
                  <thead className="sticky top-0">
                    <tr>
                      <th>N°</th>
                      <th>Désignation</th>
                      <th>U</th>
                      <th className="num">Quantité</th>
                      <th className="num">PU HT</th>
                      <th className="num">Montant HT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.lignes.map((l, i) => {
                      const ecart = ecartMontant(l);
                      return (
                        <tr key={i} className={ecart ? "bg-rouge-pale/60" : ""}>
                          <td>{l.numero}</td>
                          <td>{l.designation}</td>
                          <td>{l.unite}</td>
                          <td className="num">{formatQte(l.quantite)}</td>
                          <td className={`num ${l.prix_unitaire === null ? "text-rouge-fonce" : ""}`}>{formatMontant(l.prix_unitaire)}</td>
                          <td className={`num ${ecart ? "font-semibold text-rouge-fonce" : ""}`} title={ecart ? `Quantité × PU = ${formatMontant(l.quantite * (l.prix_unitaire ?? 0))}` : undefined}>
                            {formatMontant(l.montant ?? l.quantite * (l.prix_unitaire ?? 0))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setRes(null)}>
              Annuler
            </button>
            <button className="btn-primaire" onClick={valider} disabled={envoi || !res.lignes.length}>
              {envoi ? "Import…" : `Importer ${res.lignes.length} ligne(s)`}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
