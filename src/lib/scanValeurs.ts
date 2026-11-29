/** Mise en forme des valeurs lues dans un document scanné, avant de les proposer dans un formulaire (fonctions pures, testées). */

export interface ChampScan {
  cle: string;
  label: string;
  type?: string;
  options?: { valeur: string; label: string }[];
}

const simplifier = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** « 12/03/2026 », « 12-03-26 » ou « 2026-03-12 » → « 2026-03-12 » ; null si la date n'est pas reconnue ou n'existe pas. */
export function versDateIso(v: string): string | null {
  const s = v.trim();
  let a: number, m: number, j: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (r) [a, m, j] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})$/.exec(s))) {
    [j, m, a] = [Number(r[1]), Number(r[2]), Number(r[3])];
    if (a < 100) a += 2000;
  } else return null;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return `${a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
}

/** « 1 234 567,50 DH », « 1.234.567,50 » ou « 1234567.5 » → 1234567.5 ; null si ce n'est pas un nombre. */
export function versNombreLu(v: string): number | null {
  let s = v.replace(/[\s  ]/g, "").replace(/(dhs?|mad|€|eur|%|‰|jours?|mois)$/i, "");
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const virgule = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  if (virgule > point) s = s.replace(/\./g, "").replace(",", ".");
  else if (point > virgule && (s.match(/\./g) ?? []).length > 1) s = s.replace(/[.,](?=.*\.)/g, "");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Convertit les valeurs lues (texte) dans le type de chaque champ du formulaire.
 * Une valeur vide, inconnue du formulaire ou non convertible est écartée et signalée.
 */
export function valeursPourFormulaire(
  champs: ChampScan[],
  lues: { cle: string; valeur: string }[],
): { valeurs: Record<string, string | number>; ecartes: string[] } {
  const valeurs: Record<string, string | number> = {};
  const ecartes: string[] = [];
  for (const { cle, valeur } of lues) {
    const champ = champs.find((c) => c.cle === cle);
    const brut = (valeur ?? "").trim();
    if (!champ || !brut || cle in valeurs) continue;
    if (champ.type === "date") {
      const d = versDateIso(brut);
      if (d) valeurs[cle] = d;
      else ecartes.push(`${champ.label} : date « ${brut} » non reconnue`);
    } else if (champ.type === "nombre") {
      const n = versNombreLu(brut);
      if (n !== null) valeurs[cle] = n;
      else ecartes.push(`${champ.label} : nombre « ${brut} » non reconnu`);
    } else if (champ.type === "liste") {
      const o = (champ.options ?? []).find((x) => simplifier(x.valeur) === simplifier(brut) || simplifier(x.label) === simplifier(brut));
      if (o) valeurs[cle] = o.valeur;
      else ecartes.push(`${champ.label} : « ${brut} » ne correspond à aucun choix`);
    } else {
      valeurs[cle] = brut;
    }
  }
  return { valeurs, ecartes };
}

/** Regroupe en lignes les fragments de texte d'une page PDF (même hauteur → même ligne, de gauche à droite). */
export function lignesDePage(fragments: { str: string; x: number; y: number }[]): string {
  const lignes: { y: number; morceaux: { x: number; str: string }[] }[] = [];
  for (const f of fragments) {
    if (!f.str.trim()) continue;
    const ligne = lignes.find((l) => Math.abs(l.y - f.y) <= 2.5);
    if (ligne) ligne.morceaux.push(f);
    else lignes.push({ y: f.y, morceaux: [f] });
  }
  return lignes
    .sort((a, b) => b.y - a.y)
    .map((l) =>
      l.morceaux
        .sort((a, b) => a.x - b.x)
        .map((m) => m.str.trim())
        .join("  "),
    )
    .join("\n");
}

/** Découpe des pages de texte en lots d'au plus `max` caractères, sans couper une page (sauf si elle dépasse à elle seule). */
export function lotsDeTexte(pages: string[], max: number): { texte: string; debut: number; fin: number }[] {
  const lots: { texte: string; debut: number; fin: number }[] = [];
  let courant: string[] = [];
  let taille = 0;
  let debut = 1;
  const fermer = (fin: number) => {
    if (courant.length) lots.push({ texte: courant.join("\n\n"), debut, fin });
    courant = [];
    taille = 0;
    debut = fin + 1;
  };
  pages.forEach((p, i) => {
    for (let morceau = p; morceau.length; morceau = morceau.slice(max)) {
      const part = morceau.slice(0, max);
      if (taille + part.length > max) fermer(i);
      courant.push(part);
      taille += part.length;
    }
  });
  fermer(pages.length);
  return lots;
}
