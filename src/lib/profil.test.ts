import { describe, expect, it } from "vitest";
import { initialesDe, lireProfil, messageAuth, valeursPourModeles } from "./profil";

describe("profil de l'utilisateur", () => {
  it("lit les métadonnées du compte, champs absents compris", () => {
    expect(lireProfil(null).nom).toBe("");
    expect(lireProfil({ nom: "  Salma Bennani ", fonction: 12 })).toMatchObject({ nom: "Salma Bennani", fonction: "" });
    expect(lireProfil({ full_name: "Karim El Idrissi" }).nom).toBe("Karim El Idrissi");
  });

  it("calcule les initiales à partir du nom, à défaut de l'e-mail", () => {
    expect(initialesDe({ nom: "Salma Bennani" }, "s.bennani@example.com")).toBe("SB");
    expect(initialesDe({ nom: "Karim El Idrissi" }, "x@example.com")).toBe("KI");
    expect(initialesDe({ nom: "Salma" }, "x@example.com")).toBe("SA");
    expect(initialesDe({ nom: "" }, "essai@example.com")).toBe("ES");
  });

  it("propose les valeurs du profil pour les champs à saisir des modèles, sans champ vide", () => {
    const v = valeursPourModeles({ nom: "Salma Bennani", fonction: "Cheffe de projet", organisme: "AGENCE", service: "", telephone: "", ville: "Rabat" });
    expect(v).toMatchObject({ organisme: "AGENCE", signataire: "Salma Bennani", fonction_signataire: "Cheffe de projet", ville: "Rabat" });
    expect(v).not.toHaveProperty("service");
    expect(v).not.toHaveProperty("telephone");
  });

  it("traduit les refus du service d'authentification", () => {
    expect(messageAuth("New password should be different from the old password.")).toContain("différent de l'ancien");
    expect(messageAuth("Password should be at least 6 characters")).toContain("6 caractères");
    expect(messageAuth("autre")).toBe("autre");
  });
});
