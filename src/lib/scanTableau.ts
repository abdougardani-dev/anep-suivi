"use client";
import type { ResultatImport } from "./excel";
import { scanner } from "./scan";
import type { BpdeIA } from "./schemasIA";

/**
 * Lit un bordereau des prix ou un attachement scanné (photo, PDF) — ou un classeur dont les colonnes ne sont pas
 * reconnues — et renvoie ses lignes au format des imports. Le fichier n'est pas conservé.
 */
export async function lireTableauScanne(marcheId: string, nature: "bpde" | "attachement", fichiers: File[], onEtat: (etat: string) => void): Promise<ResultatImport> {
  const lots = await scanner<BpdeIA>("bpde", { marcheId, nature }, fichiers, onEtat);
  const lignes = lots.flatMap((l) => l.lignes);
  if (!lignes.length) throw new Error(lots.flatMap((l) => l.remarques)[0] ?? "Aucune ligne de prix trouvée dans ce document.");
  const sansQuantite = lignes.filter((l) => l.quantite === null).length;
  return {
    lignes: lignes.map((l) => ({
      numero: l.numero.trim(),
      designation: l.designation.trim(),
      unite: l.unite.trim(),
      quantite: l.quantite ?? 0,
      prix_unitaire: l.prix_unitaire,
      montant: l.montant,
    })),
    feuille: "",
    colonnes: { numero: "N°", unite: "U", prix_unitaire: "PU" },
    avertissements: [
      "Lecture par l'IA : contrôlez chaque ligne par rapport au document signé avant d'importer.",
      ...(sansQuantite ? [`${sansQuantite} ligne(s) sans quantité lisible : quantité mise à 0, à corriger.`] : []),
      ...new Set(lots.flatMap((l) => l.remarques)),
    ],
  };
}
