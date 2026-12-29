// Traducción del panel (services/translator.js), con Claude simulado.

jest.mock("@anthropic-ai/sdk", () => jest.fn());

describe("traducir al inglés", () => {
  const OLD = process.env.ANTHROPIC_API_KEY;
  let create;
  let tr;

  beforeEach(() => {
    jest.resetModules();
    process.env.ANTHROPIC_API_KEY = "test";
    create = jest.fn();
    require("@anthropic-ai/sdk").mockImplementation(() => ({ beta: { messages: { create } } }));
    tr = require("../services/translator");
  });
  afterAll(() => {
    if (OLD) process.env.ANTHROPIC_API_KEY = OLD;
    else delete process.env.ANTHROPIC_API_KEY;
  });

  test("devuelve el texto traducido", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: " Jesus, I give You my thoughts. " }] });
    expect(await tr.translateToEnglish("Jesús, te entrego mis pensamientos.")).toBe("Jesus, I give You my thoughts.");
    const params = create.mock.calls[0][0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.messages[0].content).toBe("Jesús, te entrego mis pensamientos.");
  });

  test("texto vacío: no llama a Claude", async () => {
    expect(await tr.translateToEnglish("   ")).toBe("");
    expect(create).not.toHaveBeenCalled();
  });

  test("demasiado largo → 400", async () => {
    await expect(tr.translateToEnglish("a".repeat(tr.MAX_CHARS + 1))).rejects.toMatchObject({ status: 400 });
  });

  test("si la API falla → 502 con mensaje claro", async () => {
    create.mockRejectedValue(new Error("caída"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(tr.translateToEnglish("hola")).rejects.toMatchObject({ status: 502 });
  });

  test("si Claude rechaza → error", async () => {
    create.mockResolvedValue({ stop_reason: "refusal", content: [] });
    await expect(tr.translateToEnglish("hola")).rejects.toThrow(/a mano/);
  });

  test("sin llave → 503", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    jest.resetModules();
    const t = require("../services/translator");
    await expect(t.translateToEnglish("hola")).rejects.toMatchObject({ status: 503 });
  });
});
