import { describe, expect, it } from "vitest";
import { choisirModelesGratuits, extraireJson, type ModeleCatalogue } from "./openrouterModeles";

const modele = (id: string, o: Partial<ModeleCatalogue> & { entrees?: string[]; so?: boolean; sortie?: number; prix?: string } = {}): ModeleCatalogue => ({
  id,
  context_length: o.context_length ?? 1_000_000,
  pricing: { prompt: o.prix ?? "0", completion: o.prix ?? "0" },
  architecture: { input_modalities: o.entrees ?? ["text"], output_modalities: ["text"] },
  supported_parameters: o.so ? ["structured_outputs", "response_format"] : [],
  top_provider: { max_completion_tokens: o.sortie ?? 65536 },
});

const catalogue = [
  modele("a/payant", { prix: "0.000004", so: true }),
  modele("b/texte:free", { so: true, context_length: 1_024_000 }),
  modele("c/vision:free", { entrees: ["text", "image"], so: true, context_length: 1_000_000 }),
  modele("d/vision-sans-so:free", { entrees: ["image", "text"], context_length: 262_144 }),
  modele("e/minuscule:free", { so: true, context_length: 262_144, sortie: 8192 }),
  modele("f/petit-contexte:free", { so: true, context_length: 32_000 }),
  modele("g/gratuit-sans-suffixe", { so: true }),
];

describe("choix des modèles gratuits OpenRouter", () => {
  it("ne retient que des modèles « :free » assez capables et termine par le routeur gratuit", () => {
    expect(choisirModelesGratuits(catalogue, { image: false })).toEqual(["b/texte:free", "c/vision:free", "openrouter/free"]);
  });

  it("exige la lecture d'images pour une photo", () => {
    expect(choisirModelesGratuits(catalogue, { image: true })).toEqual(["c/vision:free", "d/vision-sans-so:free", "openrouter/free"]);
  });

  it("se rabat sur le routeur gratuit si le catalogue est indisponible", () => {
    expect(choisirModelesGratuits([], { image: true })).toEqual(["openrouter/free"]);
  });
});

describe("lecture de la réponse d'un modèle", () => {
  it("extrait le JSON d'une réponse entourée de texte, d'un bloc de code ou d'un raisonnement", () => {
    expect(extraireJson('{"a":1}')).toEqual({ a: 1 });
    expect(extraireJson('Voici le résultat :\n```json\n{"a":{"b":[1,2]}}\n```\nBonne lecture.')).toEqual({ a: { b: [1, 2] } });
    expect(extraireJson('<think>je réfléchis {x}</think>{"a":2}')).toEqual({ a: 2 });
  });

  it("refuse une réponse sans objet JSON", () => {
    expect(() => extraireJson("Je ne peux pas lire ce document.")).toThrow();
  });
});
