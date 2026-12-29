const Anthropic = require("@anthropic-ai/sdk");

// Traduce al inglés los textos que la clienta escribe en español en el panel
// (botón "Traducir" de cada campo). Usa Claude; sin ANTHROPIC_API_KEY el
// botón responde con un error claro y ella puede seguir escribiendo a mano.

const MODEL = process.env.TRANSLATE_MODEL || "claude-opus-5-5";
const MAX_CHARS = 20000;

const SYSTEM = `Traduces al inglés textos de AHORA, una app devocional cristiana. Los escribe la autora en español.

- Inglés natural y cálido, como lo escribiría una autora devocional nativa; no una traducción literal.
- Conserva el tono, la persona gramatical (tú → you) y los saltos de línea.
- Mayúsculas para Dios como en el original (Él → He, Tú → You, Mi → My).
- Referencias bíblicas con los nombres ingleses habituales (Romanos 12:2 → Romans 12:2; Salmos → Psalms).
- No añadas comillas, notas ni explicaciones. Devuelve SOLO la traducción.`;

let client = null;
function getClient() {
  if (client) return client;
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client = new Anthropic();
  return client;
}

class TranslateError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

async function translateToEnglish(text) {
  const original = String(text || "");
  if (!original.trim()) return "";
  if (original.length > MAX_CHARS) {
    throw new TranslateError("El texto es demasiado largo para traducirlo de una vez.", 400);
  }
  const anthropic = getClient();
  if (!anthropic) {
    throw new TranslateError("La traducción no está configurada (falta ANTHROPIC_API_KEY).", 503);
  }

  let res;
  try {
    res = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      // Si el modelo rechazara el texto, la API lo reintenta en otro modelo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: original }],
    });
  } catch (err) {
    console.error("Traducción (Claude) falló:", err.message);
    throw new TranslateError("No se pudo traducir ahora. Inténtalo de nuevo en un momento.");
  }

  if (res.stop_reason === "refusal") {
    throw new TranslateError("Claude no pudo traducir este texto. Tradúcelo a mano.");
  }
  const out = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!out) throw new TranslateError("La traducción salió vacía. Inténtalo de nuevo.");
  return out;
}

module.exports = { translateToEnglish, TranslateError, MAX_CHARS };
