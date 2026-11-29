"use client";
import { FileSpreadsheet, FileText, Image as IconeImage, Paperclip, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { formatDate } from "@/lib/calculs";
import { inserer, ouvrirFichier, supprimer, supprimerFichier, televerser } from "@/lib/donnees";
import { EXTENSIONS_ACCEPTEES, extensionAcceptee, extensionDe, TAILLE_MAX_MO, tailleLisible } from "@/lib/fichiers";
import type { DossierMarche, PieceJointe } from "@/lib/types";
import { Erreur } from "./ui";

/** Ce que l'on range habituellement dans chaque onglet (texte d'aide de la zone de dépôt). */
const EXEMPLES: Record<string, string> = {
  apercu: "marché signé, CPS, notification, pièces générales du dossier",
  intervenants: "agréments, attestations, pouvoirs, cartes de visite",
  delais: "courriers, mises en demeure, demandes de prolongation",
  pv: "feuilles de présence, annexes et plans joints aux PV",
  attachements: "métrés, croquis, photos, attachements contradictoires",
  documents: "bordereaux de transmission, visas, avis du bureau de contrôle",
  financier: "ordres de paiement, factures, situations, révisions de prix",
  garanties: "mainlevées, attestations, courriers des organismes",
  avenants: "rapports de présentation, notes justificatives, approbations",
  reception: "PV de réception, levées de réserves, DOE",
  physique: "photos de chantier, rapports d'avancement, plannings",
  decompte: "projet de décompte signé, pièces justificatives",
  bpde: "bordereau des prix signé, détail estimatif, sous-détails de prix",
};

function Icone({ nom }: { nom: string }) {
  const ext = extensionDe(nom);
  const I = ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(ext) ? IconeImage : ext === "xlsx" ? FileSpreadsheet : FileText;
  return <I size={17} className="shrink-0 text-bleu-texte" />;
}

/**
 * Pièces jointes d'un onglet de la fiche marché : dépôt (bouton ou glisser-déposer, plusieurs fichiers),
 * ouverture par lien signé, suppression. Affichée sous chaque onglet.
 */
export function PiecesJointes({
  dossier,
  onglet,
  libelle,
  recharger,
}: {
  dossier: DossierMarche;
  onglet: string;
  libelle: string;
  recharger: () => Promise<void>;
}) {
  const entree = useRef<HTMLInputElement>(null);
  const [etat, setEtat] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [survol, setSurvol] = useState(false);
  const pieces = dossier.pieces.filter((p) => p.onglet === onglet);

  async function deposer(fichiers: File[]) {
    if (!fichiers.length || etat) return;
    setErreur(null);
    const refus: string[] = [];
    for (const [i, f] of fichiers.entries()) {
      setEtat(fichiers.length > 1 ? `Envoi ${i + 1} / ${fichiers.length}…` : "Envoi…");
      try {
        if (!extensionAcceptee(f.name)) throw new Error("format non accepté (PDF, image, Word .docx, Excel .xlsx ou texte)");
        const chemin = await televerser(dossier.marche.id, "pieces", f);
        try {
          await inserer("pieces_jointes", { marche_id: dossier.marche.id, onglet, nom: f.name.slice(0, 200), chemin, taille: f.size });
        } catch (e) {
          await supprimerFichier(chemin); // pas de fichier orphelin si l'enregistrement échoue
          throw e;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        refus.push(message.includes(f.name) ? message : `« ${f.name} » : ${message}`);
      }
    }
    setEtat(null);
    if (refus.length) setErreur(refus.join(" — "));
    await recharger();
  }

  async function retirer(p: PieceJointe) {
    if (!confirm(`Supprimer « ${p.nom} » ?`)) return;
    try {
      await supprimer("pieces_jointes", p.id);
      await supprimerFichier(p.chemin);
      await recharger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }

  if (!dossier.piecesDisponibles) {
    return (
      <section className="no-print carte mt-6 p-4 text-sm text-slate-600" aria-label="Pièces jointes">
        <p className="flex items-center gap-2 font-semibold text-encre">
          <Paperclip size={16} /> Pièces jointes
        </p>
        <p className="mt-1">
          Indisponibles : base de données à mettre à jour. Appliquez le fichier <code>supabase/migrations/20261129000000_pieces_jointes.sql</code> (voir README).
        </p>
      </section>
    );
  }

  return (
    <section
      className={`no-print carte mt-6 p-4 transition sm:p-5 ${survol ? "ring-2 ring-bleu" : ""}`}
      aria-label={`Pièces jointes — ${libelle}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSurvol(false);
        deposer([...e.dataTransfer.files]);
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Paperclip size={16} /> Pièces jointes — {libelle}
          {pieces.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{pieces.length}</span>}
        </h2>
        <button className="btn ml-auto" onClick={() => entree.current?.click()} disabled={!!etat}>
          <Upload size={15} className={etat ? "animate-pulse" : ""} /> {etat ?? "Ajouter des fichiers"}
        </button>
        <input
          ref={entree}
          type="file"
          multiple
          hidden
          accept={`${EXTENSIONS_ACCEPTEES},application/pdf,image/*`}
          onChange={(e) => {
            const f = [...(e.target.files ?? [])];
            e.target.value = "";
            deposer(f);
          }}
        />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Scans et fichiers de cet onglet{EXEMPLES[onglet] ? ` : ${EXEMPLES[onglet]}` : ""}. PDF, photo, Word ou Excel, {TAILLE_MAX_MO} Mo par fichier ; glisser-déposer
        possible.
      </p>
      <div className="mt-3">
        <Erreur message={erreur} />
      </div>
      {pieces.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500">Aucun fichier joint à cet onglet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {pieces.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Icone nom={p.nom} />
              <button
                className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline"
                title={`Ouvrir « ${p.nom} »`}
                onClick={() => ouvrirFichier(p.chemin).catch((e) => setErreur(e instanceof Error ? e.message : String(e)))}
              >
                {p.nom}
              </button>
              <span className="hidden shrink-0 text-xs tabular-nums text-slate-500 sm:inline">{tailleLisible(Number(p.taille))}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">{formatDate(p.created_at.slice(0, 10))}</span>
              <button className="btn-icone hover:text-rouge-fonce" aria-label={`Supprimer ${p.nom}`} title="Supprimer" onClick={() => retirer(p)}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
