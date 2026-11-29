"use client";
/**
 * Lecture d'un document scanné, sans le conserver.
 *
 * Le fichier choisi (photo, PDF, Word, Excel, texte) est préparé dans le navigateur : texte extrait quand il existe,
 * sinon pages converties en images allégées. Seul ce contenu est envoyé à l'IA, par lots ; rien n'est déposé dans le
 * stockage, et seules les données extraites sont enregistrées.
 */
import PizZip from "pizzip";
import { appelerRouteIA, exigerIA } from "./donnees";
import { excelEnTexte } from "./excel";
import { extensionDe } from "./fichiers";
import { lignesDePage, lotsDeTexte } from "./scanValeurs";

export type SourceScan = { texte: string } | { images: string[] };

/** Formats lisibles : attribut « accept » des champs fichier de scan. */
export const FORMATS_SCAN = "image/*,application/pdf,.pdf,.jpg,.jpeg,.png,.webp,.docx,.txt";
const IMAGES = ["jpg", "jpeg", "png", "webp", "heic", "heif", "gif", "bmp"];
const TABLEURS = ["xlsx", "xls", "xlsm", "csv", "ods"];

/** Plus grand côté d'une page envoyée, en pixels : assez pour lire les chiffres d'un tableau A4. */
const COTE_MAX = 1700;
/** Pages par requête en mode image, et caractères par requête en mode texte (corps de requête limité par l'hébergeur). */
const PAGES_PAR_LOT = 4;
const CARACTERES_PAR_LOT = 120_000;
const OCTETS_PAR_LOT = 3_300_000;
/** Au-delà, l'utilisateur confirme : chaque lot est une requête d'IA (quota journalier des modèles gratuits). */
const LOTS_SANS_CONFIRMATION = 6;

function versJpeg(source: CanvasImageSource, largeur: number, hauteur: number, qualite: number, echelle = 1): string {
  const ratio = Math.min(1, COTE_MAX / Math.max(largeur, hauteur)) * echelle;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(largeur * ratio));
  canvas.height = Math.max(1, Math.round(hauteur * ratio));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", qualite);
}

async function imageDeFichier(f: File, qualite: number, echelle: number): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(f);
  } catch {
    throw new Error(`« ${f.name} » : image illisible par ce navigateur (les photos HEIC sont à convertir en JPEG).`);
  }
  try {
    return versJpeg(bitmap, bitmap.width, bitmap.height, qualite, echelle);
  } finally {
    bitmap.close();
  }
}

type DocumentPdf = import("pdfjs-dist").PDFDocumentProxy;

async function ouvrirPdf(f: File): Promise<DocumentPdf> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  } catch (e) {
    const protege = e instanceof Error && e.name === "PasswordException";
    throw new Error(`« ${f.name} » : ${protege ? "PDF protégé par mot de passe" : "PDF illisible ou endommagé"}.`);
  }
}

async function textesDuPdf(doc: DocumentPdf): Promise<string[]> {
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const contenu = await page.getTextContent();
    pages.push(
      lignesDePage(
        contenu.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: it.transform[4], y: it.transform[5] }] : [])),
      ),
    );
  }
  return pages;
}

async function imageDePagePdf(doc: DocumentPdf, numero: number, qualite: number, echelle: number): Promise<string> {
  const page = await doc.getPage(numero);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, COTE_MAX / Math.max(base.width, base.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return versJpeg(canvas, canvas.width, canvas.height, qualite, echelle);
}

function texteDuDocx(octets: ArrayBuffer, nom: string): string {
  const xml = new PizZip(octets).file("word/document.xml")?.asText();
  if (!xml) throw new Error(`« ${nom} » : document Word illisible.`);
  const decoder = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return decoder(
    xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>|<\/w:p>|<\/w:tr>/g, "\n")
      .replace(/<\/w:tc>/g, "\t")
      .replace(/<[^>]+>/g, ""),
  ).replace(/\n{3,}/g, "\n\n");
}

export interface PlanScan {
  /** Nombre de requêtes d'IA nécessaires. */
  lots: number;
  pages: number;
  mode: "texte" | "images";
  /** Contenu du lot `i` (à partir de 0) et pages qu'il couvre. */
  lire(i: number): Promise<{ source: SourceScan; repere: string }>;
}

/** Une page à convertir en image, à la demande (les images ne sont pas toutes gardées en mémoire). */
type Page = (qualite: number, echelle: number) => Promise<string>;

/** Analyse les fichiers choisis et prépare leur lecture par lots. */
export async function planifierScan(fichiers: File[]): Promise<PlanScan> {
  if (!fichiers.length) throw new Error("Aucun fichier choisi.");
  const textes: string[] = [];
  const pages: Page[] = [];
  const pdfs: { doc: DocumentPdf; textes: string[] }[] = [];

  for (const f of fichiers) {
    const ext = extensionDe(f.name);
    if (IMAGES.includes(ext) || f.type.startsWith("image/")) {
      pages.push((q, e) => imageDeFichier(f, q, e));
    } else if (ext === "pdf" || f.type === "application/pdf") {
      const doc = await ouvrirPdf(f);
      pdfs.push({ doc, textes: await textesDuPdf(doc) });
    } else if (ext === "docx") {
      textes.push(texteDuDocx(await f.arrayBuffer(), f.name));
    } else if (ext === "txt") {
      textes.push(await f.text());
    } else if (TABLEURS.includes(ext)) {
      textes.push(await excelEnTexte(f));
    } else {
      throw new Error(`« ${f.name} » : format non pris en charge (photo, PDF, Word .docx, Excel ou texte ; les anciens .doc sont à enregistrer en .docx).`);
    }
  }

  // Un PDF est lu en texte s'il en contient vraiment ; un PDF scanné (ou des photos) passe en images.
  const pdfAvecTexte = (p: { textes: string[] }) => p.textes.join("").replace(/\s/g, "").length >= 80 * p.textes.length;
  const enImages = pages.length > 0 || pdfs.some((p) => !pdfAvecTexte(p));

  if (!enImages) {
    for (const p of pdfs) textes.push(...p.textes);
    const lots = lotsDeTexte(textes, CARACTERES_PAR_LOT);
    if (!lots.length) throw new Error("Le document ne contient pas de texte.");
    return {
      lots: lots.length,
      pages: textes.length,
      mode: "texte",
      lire: async (i) => ({
        source: { texte: lots[i].texte },
        repere: lots.length > 1 ? `Partie ${i + 1} sur ${lots.length} d'un document lu en plusieurs parties.` : "",
      }),
    };
  }

  if (textes.length) throw new Error("Scannez les photos et PDF scannés séparément des fichiers Word, Excel ou texte.");
  for (const p of pdfs) for (let n = 1; n <= p.doc.numPages; n++) pages.push((q, e) => imageDePagePdf(p.doc, n, q, e));
  const nbLots = Math.ceil(pages.length / PAGES_PAR_LOT);
  return {
    lots: nbLots,
    pages: pages.length,
    mode: "images",
    lire: async (i) => {
      const lot = pages.slice(i * PAGES_PAR_LOT, (i + 1) * PAGES_PAR_LOT);
      // Si le lot dépasse la taille admise par le serveur, les pages sont allégées (qualité, puis dimensions).
      let images: string[] = [];
      for (const [qualite, echelle] of [[0.78, 1], [0.6, 1], [0.6, 0.8], [0.5, 0.65]] as const) {
        images = [];
        for (const page of lot) images.push(await page(qualite, echelle));
        if (images.reduce((s, x) => s + x.length, 0) <= OCTETS_PAR_LOT) break;
      }
      const debut = i * PAGES_PAR_LOT + 1;
      return {
        source: { images },
        repere:
          nbLots > 1
            ? `Ces images sont les pages ${debut} à ${debut + lot.length - 1} d'un document de ${pages.length} pages, lu en plusieurs parties : ne traite que ce qu'elles montrent.`
            : "",
      };
    },
  };
}

/**
 * Fait lire un document par une route d'IA, lot par lot, et renvoie la réponse de chaque lot.
 * Le document n'est ni déposé ni conservé.
 */
export async function scanner<T>(route: string, corps: object, fichiers: File[], onEtat: (etat: string) => void): Promise<T[]> {
  await exigerIA();
  onEtat("Préparation du document…");
  const plan = await planifierScan(fichiers);
  if (
    plan.lots > LOTS_SANS_CONFIRMATION &&
    !confirm(
      `Ce document (${plan.pages} page(s)${plan.mode === "images" ? " scannées" : ""}) sera lu en ${plan.lots} requêtes d'IA. Les modèles gratuits sont limités à 20 requêtes par minute et 50 par jour. Continuer ?`,
    )
  ) {
    throw new Error("Lecture annulée.");
  }
  const reponses: T[] = [];
  for (let i = 0; i < plan.lots; i++) {
    onEtat(plan.lots > 1 ? `Lecture par l'IA… ${i + 1} / ${plan.lots}` : "Lecture par l'IA…");
    const { source, repere } = await plan.lire(i);
    reponses.push(await appelerRouteIA<T>(route, { ...corps, source, repere }));
  }
  return reponses;
}
