import { describe, expect, it, vi } from "vitest";
import { compareNewsroomModels, isZeroPriceModel, validateLabInput } from "@/lib/newsroomLab";

const input = { topic: "Test", facts: "Faits fournis par la source officielle et vérifiés avant le test de rédaction.", sources: "https://example.com/source", models: ["author/model-a:free", "author/model-b:free"] };
const catalog = { data: input.models.map((id) => ({ id, pricing: { prompt: "0", completion: "0", request: "0" } })) };
describe("laboratoire rédactionnel", () => {
  it("refuse les modèles payants, les doublons et les sources invalides", () => {
    expect(() => validateLabInput({ ...input, models: ["author/model-a", "author/model-b:free"] })).toThrow();
    expect(() => validateLabInput({ ...input, models: [input.models[0], input.models[0]] })).toThrow();
    expect(() => validateLabInput({ ...input, sources: "http://example.com" })).toThrow();
    expect(isZeroPriceModel({ pricing: { prompt: "0", completion: "0", request: "0.01" } })).toBe(false);
    expect(isZeroPriceModel({ pricing: { prompt: "0" } })).toBe(false);
  });
  it("vérifie les prix avant toute génération et interdit le repli payant", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [{ id: input.models[0], pricing: { prompt: "0", completion: "0.1" } }] }));
    await expect(compareNewsroomModels(input, { key: "test", charter: "charte", fetcher })).rejects.toThrow("prix nul");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("envoie le même dossier aux deux modèles et conserve leurs réponses distinctes", async () => {
    const fetcher = vi.fn(async (url, opts) => {
      if (url.endsWith("/models")) return Response.json(catalog);
      const request = JSON.parse(opts.body);
      return Response.json({ model: request.model, choices: [{ message: { content: `Article ${request.model}` } }], usage: { total_tokens: 80 } });
    });
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result.map((entry) => entry.article)).toEqual(["Article author/model-a:free", "Article author/model-b:free"]);
    const calls = fetcher.mock.calls.slice(1).map(([, opts]) => JSON.parse(opts.body));
    expect(calls[0].messages).toEqual(calls[1].messages);
    expect(calls.every((call) => call.max_tokens === 2200)).toBe(true);
  });
  it("n'affiche pas de réponse inventée quand un fournisseur échoue", async () => {
    const fetcher = vi.fn(async (url) => url.endsWith("/models") ? Response.json(catalog) : new Response("error", { status: 429 }));
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result.every((entry) => !entry.ok && !entry.article)).toBe(true);
    expect(result[0].error).toContain("429");
  });
  it("signale une génération interrompue sans présenter un texte partiel comme terminé", async () => {
    const fetcher = vi.fn(async (url) => url.endsWith("/models") ? Response.json(catalog) : Response.json({ choices: [{ finish_reason: "length", message: { content: "Texte tronqué" } }] }));
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result.every((entry) => !entry.ok && !entry.article && entry.error.includes("interrompue"))).toBe(true);
  });
  it("distingue une réponse vide d'une génération interrompue", async () => {
    const fetcher = vi.fn(async (url) => url.endsWith("/models") ? Response.json(catalog) : Response.json({ choices: [{ finish_reason: "stop", message: { content: "" } }] }));
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result.every((entry) => !entry.ok && entry.error.includes("aucun texte"))).toBe(true);
  });
  it("désactive le raisonnement uniquement quand le catalogue le permet explicitement", async () => {
    const modelCatalog = { data: [
      { id: input.models[0], pricing: { prompt: "0", completion: "0" }, reasoning: { mandatory: false }, supported_parameters: ["reasoning"] },
      { id: input.models[1], pricing: { prompt: "0", completion: "0" }, reasoning: { mandatory: true }, supported_parameters: ["reasoning"] },
    ] };
    const requests = [];
    const fetcher = vi.fn(async (url, opts) => {
      if (url.endsWith("/models")) return Response.json(modelCatalog);
      requests.push(JSON.parse(opts.body));
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: "Article" } }] });
    });
    await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(requests[0].reasoning).toEqual({ enabled: false });
    expect(requests[1]).not.toHaveProperty("reasoning");
  });
  it("identifie une limite OpenRouter ou fournisseur sans afficher la réponse brute", async () => {
    const fetcher = vi.fn(async (url, opts) => {
      if (url.endsWith("/models")) return Response.json(catalog);
      const { model } = JSON.parse(opts.body);
      const source = model === input.models[0] ? "openrouter_free_tier_per_minute" : "upstream_provider_shared_pool";
      return Response.json({ error: { metadata: { limit_source: source }, message: "secret interne" } }, { status: 429 });
    });
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result[0].error).toContain("par minute");
    expect(result[1].error).toContain("fournisseur");
    expect(JSON.stringify(result)).not.toContain("secret interne");
  });
  it("refuse une génération filtrée ou interrompue par une erreur fournisseur", async () => {
    const fetcher = vi.fn(async (url, opts) => {
      if (url.endsWith("/models")) return Response.json(catalog);
      const { model } = JSON.parse(opts.body);
      return Response.json({ choices: [{ finish_reason: model === input.models[0] ? "content_filter" : "error", message: { content: "Texte incomplet" } }] });
    });
    const result = await compareNewsroomModels(input, { key: "test", charter: "charte", fetcher });
    expect(result.every((entry) => !entry.ok && !entry.article)).toBe(true);
  });
});
