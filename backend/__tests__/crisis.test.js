// Detección de crisis en el chat y líneas de ayuda por país (services/crisis.js).

jest.mock("@anthropic-ai/sdk", () => jest.fn());

const {
  detectCrisis,
  helpLines,
  crisisReply,
  paisDe,
  lineasParaPrompt,
} = require("../services/crisis");

describe("detecta mensajes de crisis", () => {
  test.each([
    "me quiero morir",
    "Me quiero morir",
    "¡ME QUIERO MORIR!",
    "quiero morirme ya",
    "a veces pienso en quitarme la vida",
    "no quiero seguir viviendo",
    "no quiero vivir más",
    "estoy pensando en suicidarme",
    "he pensado en el suicidio",
    "quiero matarme",
    "ojalá no despertara mañana",
    "quiero acabar con mi vida",
    "estarían mejor sin mí… mejor estaría muerta",
    "I want to die",
    "i wanna die",
    "I'm going to kill myself",
    "I don't want to live anymore",
    "I want to end my life",
    "thinking about suicide",
    "Malisimo no quiero estar mas en este mundo",
    "no quiero estar más aquí",
    "ya no quiero existir",
    "I keep thinking about ending my life",
    "thinking of ending it all",
    "I'm taking my own life",
  ])("«%s»", (texto) => {
    expect(detectCrisis(texto)).toBe(true);
  });
});

describe("no salta con mensajes normales", () => {
  test.each([
    "hoy me siento cansada, ¿me acompañas?",
    "me muero de risa con mi hija",
    "tengo miedo de morir algún día, como todos",
    "mi abuela murió el año pasado y la extraño",
    "estoy muerta de cansancio",
    "voy a cortarme el pelo",
    "quiero vivir con más paz",
    "I'm dying to see my family",
    "this traffic is killing me",
    "I need to end my shift early",
    "this is ending my patience",
    "the movie is ending",
    "no quiero estar sola esta noche",
  ])("«%s»", (texto) => {
    expect(detectCrisis(texto)).toBe(false);
  });
});

describe("país y líneas de ayuda", () => {
  test("España por zona horaria: 024 y 112", () => {
    const h = helpLines({ timezone: "Europe/Madrid", locale: "es" });
    expect(h.country).toBe("ES");
    expect(h.lines.map((l) => l.number)).toEqual(["024", "112"]);
  });

  test("Canarias también es España", () => {
    expect(paisDe({ timezone: "Atlantic/Canary" })).toBe("ES");
  });

  test("Estados Unidos (Los Ángeles): 988 y 911, en inglés", () => {
    const h = helpLines({ timezone: "America/Los_Angeles", locale: "en" });
    expect(h.country).toBe("US");
    expect(h.lines.map((l) => l.number)).toEqual(["988", "911"]);
    expect(h.lines[0].label).toBe("Suicide & Crisis Lifeline");
  });

  test("México: Línea de la Vida y 911", () => {
    const h = helpLines({ timezone: "America/Mexico_City" });
    expect(h.country).toBe("MX");
    expect(h.lines[0]).toMatchObject({ number: "8009112000", display: "800 911 2000" });
  });

  test("el país escrito en el perfil manda sobre la zona horaria", () => {
    expect(paisDe({ country: "España", timezone: "America/New_York" })).toBe("ES");
    expect(paisDe({ country: "Estados Unidos", timezone: "Europe/Madrid" })).toBe("US");
  });

  test("país desconocido: 112 y 911 genéricos, y el buscador de findahelpline", () => {
    const h = helpLines({ country: "blabla" });
    expect(h.country).toBe("OTRO");
    expect(h.lines.map((l) => l.number)).toEqual(["112", "911"]);
    expect(h.link.url).toBe("https://findahelpline.com/es-ES");
  });

  test("sin datos: genéricos, nunca vacío", () => {
    expect(helpLines({}).lines.length).toBeGreaterThan(0);
  });

  test("Portugal por zona horaria (Lisboa, Madeira, Azores): 1411 y 112", () => {
    for (const timezone of ["Europe/Lisbon", "Atlantic/Madeira", "Atlantic/Azores"]) {
      const h = helpLines({ timezone });
      expect(h.country).toBe("PT");
      expect(h.lines.map((l) => l.number)).toEqual(["1411", "112"]);
    }
  });

  test("Portugal escrito en el perfil", () => {
    expect(paisDe({ country: "Portugal", timezone: "America/New_York" })).toBe("PT");
  });
});

describe("cualquier país, sin números escritos a mano", () => {
  // [cómo llega el país, código, número de emergencias]
  test.each([
    [{ timezone: "Europe/Rome" }, "IT", "112"],
    [{ timezone: "Europe/Paris" }, "FR", "112"],
    [{ timezone: "Europe/Berlin" }, "DE", "112"],
    [{ timezone: "Europe/London" }, "GB", "999"],
    [{ timezone: "America/Caracas" }, "VE", "911"],
    [{ timezone: "America/Bogota" }, "CO", "123"],
    [{ timezone: "America/Argentina/Buenos_Aires" }, "AR", "911"],
    [{ timezone: "America/Sao_Paulo" }, "BR", "192"],
    [{ timezone: "America/Santiago" }, "CL", "131"],
    [{ timezone: "Asia/Tokyo" }, "JP", "119"],
    [{ timezone: "Australia/Sydney" }, "AU", "000"],
    [{ country: "Italia" }, "IT", "112"],
    [{ country: "Italy" }, "IT", "112"],
    [{ country: "venezuela" }, "VE", "911"],
    [{ country: "Vivo en Caracas, Venezuela" }, "VE", "911"],
    [{ country: "Perú" }, "PE", undefined],
    [{ country: "República Dominicana" }, "DO", "911"],
    [{ country: "EEUU" }, "US", "911"],
    [{ country: "USA" }, "US", "911"],
    [{ country: "Inglaterra" }, "GB", "999"],
    [{ country: "Guinea Ecuatorial" }, "GQ", undefined],
  ])("%j -> %s", (user, cc, emergencias) => {
    const h = helpLines(user);
    expect(h.country).toBe(cc);
    if (emergencias) expect(h.lines.at(-1).number).toBe(emergencias);
    expect(h.lines.length).toBeGreaterThan(0);
  });

  test("Italia: 112 y enlace a las líneas de Italia, en español", () => {
    const h = helpLines({ timezone: "Europe/Rome", locale: "es" });
    expect(h.countryName).toBe("Italia");
    expect(h.lines).toEqual([{ number: "112", display: "112", label: "Emergencias" }]);
    expect(h.link).toEqual({
      url: "https://findahelpline.com/es-ES/countries/it/topics/suicidal-thoughts",
      label: "Más líneas de ayuda en Italia",
    });
  });

  test("Venezuela en inglés: enlace sin prefijo de idioma", () => {
    const h = helpLines({ timezone: "America/Caracas", locale: "en" });
    expect(h.link.url).toBe("https://findahelpline.com/countries/ve/topics/suicidal-thoughts");
    expect(h.link.label).toBe("More helplines in Venezuela");
  });

  test("mercados principales: línea especializada primero y emergencias después", () => {
    const n = (u) => helpLines(u).lines.map((l) => l.number);
    expect(n({ timezone: "America/New_York" })).toEqual(["988", "911"]);
    expect(n({ timezone: "America/Toronto" })).toEqual(["988", "911"]);
    expect(n({ timezone: "America/Mexico_City" })).toEqual(["8009112000", "911"]);
    expect(n({ timezone: "Europe/Madrid" })).toEqual(["024", "112"]);
    expect(n({ timezone: "Europe/Lisbon" })).toEqual(["1411", "112"]);
  });

  test("el país del perfil manda sobre la zona horaria", () => {
    expect(paisDe({ country: "Italia", timezone: "America/New_York" })).toBe("IT");
  });

  test("un alias corto solo vale si es el texto entero", () => {
    // "us" dentro de una frase no es Estados Unidos.
    expect(paisDe({ country: "con todos nosotros" })).toBe(null);
  });

  test("país sin página en findahelpline: enlace al buscador general", () => {
    const h = helpLines({ country: "Guinea Ecuatorial" });
    expect(h.link.url).toBe("https://findahelpline.com/es-ES");
  });

  test("siempre hay tarjeta: números y enlace, pase lo que pase", () => {
    for (const u of [{}, { timezone: "Etc/UTC" }, { timezone: "Antarctica/Troll" }, { country: "???" }]) {
      const h = helpLines(u);
      expect(h.lines.length).toBeGreaterThan(0);
      expect(h.link.url).toMatch(/^https:\/\/findahelpline\.com/);
    }
  });
});

describe("lo que la IA sabe de las líneas de ayuda", () => {
  test("en Italia: su país, solo el 112, y que no escriba la web", () => {
    const p = lineasParaPrompt({ timezone: "Europe/Rome" });
    expect(p).toContain("La persona está en Italia");
    expect(p).toContain("112");
    expect(p).not.toContain("911");
    expect(p).toMatch(/no escribas direcciones web/);
  });

  test("en Portugal: su país y solo 1411 y 112, nunca España", () => {
    const p = lineasParaPrompt({ timezone: "Europe/Lisbon", locale: "en" });
    expect(p).toContain("Portugal");
    expect(p).toContain("1411");
    expect(p).toContain("112");
    expect(p).not.toContain("024");
    expect(p).not.toContain("España");
  });

  test("los números coinciden con los de la tarjeta de la app", () => {
    const user = { timezone: "America/Chicago" };
    const p = lineasParaPrompt(user);
    for (const l of helpLines(user).lines) expect(p).toContain(l.display);
  });

  test("país desconocido: pide no suponerlo", () => {
    const p = lineasParaPrompt({});
    expect(p).toMatch(/No sabemos en qué país/);
    expect(p).toContain("112");
  });
});

describe("respuesta de reserva", () => {
  test("nombra el número principal de su país", () => {
    expect(crisisReply({ timezone: "Europe/Madrid", locale: "es" })).toContain("024");
    expect(crisisReply({ timezone: "America/Chicago", locale: "en" })).toContain("988");
  });
});

describe("el Compañero sin IA usa la reserva de crisis", () => {
  const OLD = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => delete process.env.ANTHROPIC_API_KEY);
  afterAll(() => {
    if (OLD) process.env.ANTHROPIC_API_KEY = OLD;
  });

  test("con crisis: mensaje de contención con el número", async () => {
    const companion = require("../services/companion");
    const r = await companion.reply(
      [{ role: "user", text: "me quiero morir" }],
      { timezone: "Europe/Madrid", locale: "es" },
      { crisis: true }
    );
    expect(r).toContain("024");
  });

  test("sin crisis: sigue con las frases de siempre", async () => {
    const companion = require("../services/companion");
    const r = await companion.reply([{ role: "user", text: "hola" }], { locale: "es" });
    expect(r).not.toContain("024");
  });
});

describe("clasificador con Claude Haiku", () => {
  const Anthropic = require("@anthropic-ai/sdk");
  const OLD = process.env.ANTHROPIC_API_KEY;
  let create;
  let crisis;

  beforeEach(() => {
    jest.resetModules();
    process.env.ANTHROPIC_API_KEY = "test";
    create = jest.fn();
    require("@anthropic-ai/sdk").mockImplementation(() => ({ messages: { create } }));
    crisis = require("../services/crisis");
  });
  afterAll(() => {
    if (OLD) process.env.ANTHROPIC_API_KEY = OLD;
    else delete process.env.ANTHROPIC_API_KEY;
  });

  const responde = (text, stop_reason = "end_turn") =>
    create.mockResolvedValue({ stop_reason, content: [{ type: "text", text }] });

  test("marca una frase que el regex no ve", async () => {
    responde("SI");
    expect(crisis.detectCrisis("ya no aguanto más, todos estarían mejor sin mí")).toBe(false);
    expect(await crisis.classifyCrisis("ya no aguanto más, todos estarían mejor sin mí")).toBe(true);
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-5-5");
  });

  test("NO → false", async () => {
    responde("NO");
    expect(await crisis.classifyCrisis("me muero de risa")).toBe(false);
  });

  test("si la API falla, false (queda el regex)", async () => {
    create.mockRejectedValue(new Error("caída"));
    expect(await crisis.classifyCrisis("ya no puedo más")).toBe(false);
  });

  test("si Claude rechaza, false", async () => {
    responde("", "refusal");
    expect(await crisis.classifyCrisis("algo")).toBe(false);
  });

  test("isCrisis no llama a Claude si el regex ya saltó", async () => {
    expect(await crisis.isCrisis("me quiero morir")).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  test("sin llave no llama a Claude", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    jest.resetModules();
    const c = require("../services/crisis");
    expect(await c.classifyCrisis("ya no puedo más")).toBe(false);
  });
});
