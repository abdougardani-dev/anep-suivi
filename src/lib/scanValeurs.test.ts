import { describe, expect, it } from "vitest";
import { lignesDePage, lotsDeTexte, valeursPourFormulaire, versDateIso, versNombreLu, type ChampScan } from "./scanValeurs";

describe("valeurs lues dans un document scanné", () => {
  it("reconnaît les dates écrites à la française ou au format ISO, et refuse les dates impossibles", () => {
    expect(versDateIso("12/03/2026")).toBe("2026-03-12");
    expect(versDateIso("2026-03-12")).toBe("2026-03-12");
    expect(versDateIso("5.1.26")).toBe("2026-01-05");
    expect(versDateIso("31/02/2026")).toBeNull();
    expect(versDateIso("mars 2026")).toBeNull();
  });

  it("lit les nombres avec séparateurs de milliers et virgule décimale", () => {
    expect(versNombreLu("1 234 567,50 DH")).toBe(1234567.5);
    expect(versNombreLu("1.234.567,50")).toBe(1234567.5);
    expect(versNombreLu("1,234,567.50")).toBe(1234567.5);
    expect(versNombreLu("250000")).toBe(250000);
    expect(versNombreLu("15 jours")).toBe(15);
    expect(versNombreLu("néant")).toBeNull();
  });

  const champs: ChampScan[] = [
    { cle: "type", label: "Type", type: "liste", options: [{ valeur: "arret", label: "Arrêt" }, { valeur: "reprise", label: "Reprise" }] },
    { cle: "numero", label: "N° de l'OS" },
    { cle: "date_emission", label: "Date d'effet", type: "date" },
    { cle: "jours_supplementaires", label: "Jours supplémentaires", type: "nombre" },
  ];

  it("convertit chaque valeur dans le type du champ et écarte ce qui n'est pas exploitable", () => {
    const r = valeursPourFormulaire(champs, [
      { cle: "type", valeur: "ARRET" },
      { cle: "numero", valeur: " OS n° 3 " },
      { cle: "date_emission", valeur: "01/06/2026" },
      { cle: "jours_supplementaires", valeur: "quinze" },
      { cle: "inconnu", valeur: "x" },
      { cle: "numero", valeur: "doublon" },
    ]);
    expect(r.valeurs).toEqual({ type: "arret", numero: "OS n° 3", date_emission: "2026-06-01" });
    expect(r.ecartes).toEqual(["Jours supplémentaires : nombre « quinze » non reconnu"]);
  });

  it("n'impose pas un choix que le document ne donne pas", () => {
    const r = valeursPourFormulaire(champs, [{ cle: "type", valeur: "Notification" }]);
    expect(r.valeurs).toEqual({});
    expect(r.ecartes[0]).toContain("aucun choix");
  });
});

describe("préparation du texte d'un PDF", () => {
  it("reconstitue les lignes d'une page, de haut en bas et de gauche à droite", () => {
    const page = lignesDePage([
      { str: "45,00", x: 400, y: 700 },
      { str: "101", x: 40, y: 701 },
      { str: "Terrassement", x: 90, y: 700 },
      { str: "BORDEREAU DES PRIX", x: 200, y: 780 },
      { str: " ", x: 0, y: 650 },
    ]);
    expect(page).toBe("BORDEREAU DES PRIX\n101  Terrassement  45,00");
  });

  it("découpe en lots sans couper une page, sauf si elle dépasse la limite à elle seule", () => {
    const lots = lotsDeTexte(["a".repeat(60), "b".repeat(60), "c".repeat(30)], 100);
    expect(lots.map((l) => [l.debut, l.fin, l.texte.length])).toEqual([
      [1, 1, 60],
      [2, 3, 92],
    ]);
    expect(lotsDeTexte(["x".repeat(250)], 100).map((l) => l.texte.length)).toEqual([100, 100, 50]);
    expect(lotsDeTexte([], 100)).toEqual([]);
  });
});
