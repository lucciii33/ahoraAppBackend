// Detección de crisis en el chat del Compañero y líneas de ayuda por país.
//
// Corre ANTES de llamar a la IA y no depende de ella: si alguien escribe que
// se quiere morir, la respuesta lleva siempre los números de ayuda de su país,
// aunque Claude esté caído o sin llave. La app los pinta como una tarjeta con
// botones para llamar.
//
// La lista de frases es deliberadamente amplia: ante la duda, mostrar la
// tarjeta de más es mucho mejor que no mostrarla.

// Minúsculas, sin tildes y sin signos, para que "¡Me quiero MORIR!" y
// "me quiero morir" se detecten igual.
const normalizar = (s = "") =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const PATRONES = [
  // Español
  /\b(me )?quiero morir(me)?\b/,
  /\bme quiero matar\b/,
  /\bquiero matarme\b/,
  /\bmatarme\b/,
  /\bme voy a matar\b/,
  /\bsuicid/,
  /\bquitarme la vida\b/,
  /\bacabar con mi vida\b/,
  /\bterminar con mi vida\b/,
  /\bno quiero (seguir )?vivir\b/,
  /\bno quiero seguir (aqui|viviendo)\b/,
  /\bno quiero (estar|seguir) (mas )?en este mundo\b/,
  /\bno quiero estar (viva?|mas aqui)\b/,
  /\bno quiero existir\b/,
  /\bno vale la pena (seguir )?vivir\b/,
  /\bojala (no despertara|no despertar|estuviera muerta?|me muriera)\b/,
  /\bdesaparecer para siempre\b/,
  /\bhacerme dano\b/,
  /\bcortarme las venas\b/,
  /\bacabar con todo\b/,
  /\bmejor (estaria|estarian) (muerta?|sin mi)\b/,
  // Inglés
  /\b(i )?want to die\b/,
  /\bwanna die\b/,
  /\bkill(ing)? myself\b/,
  /\bend(ing)? (my life|it all)\b/,
  /\b(take|taking) my (own )?life\b/,
  /\bsuicid/,
  /\bdon'?t want to (live|be alive|be here)\b/,
  /\bhurt myself\b/,
  /\bself ?harm\b/,
  /\bcut myself\b/,
  /\bbetter off dead\b/,
  /\bno reason to live\b/,
];

function detectCrisis(text) {
  const t = normalizar(text);
  return PATRONES.some((re) => re.test(t));
}

// Segunda capa: Claude Haiku lee el mensaje y dice si hay riesgo, para pillar
// lo que el regex no ve ("ya no aguanto más", "todos estarían mejor sin mí").
// Si no hay llave, tarda más de CLASIFICADOR_MS o falla, devuelve false y
// queda solo el regex: nunca bloquea ni rompe el chat.
const Anthropic = require("@anthropic-ai/sdk");
const CLASIFICADOR_MODEL = process.env.CRISIS_MODEL || "claude-haiku-5-5";
const CLASIFICADOR_MS = 8000;
const CLASIFICADOR_PROMPT = `Eres un clasificador de seguridad para una app devocional cristiana. Recibes un mensaje que una persona escribió en un chat.
Responde SOLO "SI" si el mensaje expresa ideas de suicidio, deseo de morir o de no existir, o intención de hacerse daño (aunque sea indirecto: "ya no aguanto más", "todos estarían mejor sin mí", "quiero desaparecer para siempre").
Responde SOLO "NO" en cualquier otro caso, incluidas expresiones hechas ("me muero de risa", "estoy muerta de cansancio") y tristeza o estrés sin riesgo.
Sin explicaciones.`;

let clasificador = null;
function getClasificador() {
  if (clasificador) return clasificador;
  if (!process.env.ANTHROPIC_API_KEY) return null;
  clasificador = new Anthropic({ timeout: CLASIFICADOR_MS, maxRetries: 0 });
  return clasificador;
}

async function classifyCrisis(text) {
  const anthropic = getClasificador();
  if (!anthropic || !text) return false;
  try {
    const res = await anthropic.messages.create({
      model: CLASIFICADOR_MODEL,
      max_tokens: 1024,
      output_config: { effort: "low" },
      system: CLASIFICADOR_PROMPT,
      messages: [{ role: "user", content: `Mensaje:\n"""${text}"""` }],
    });
    if (res.stop_reason === "refusal") return false;
    const out = res.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim()
      .toUpperCase();
    return out.startsWith("SI") || out.startsWith("SÍ");
  } catch (err) {
    console.error("Clasificador de crisis falló, uso solo regex:", err.message);
    return false;
  }
}

// Regex primero (instantáneo); si no salta, pregunta a Claude.
async function isCrisis(text) {
  if (detectCrisis(text)) return true;
  return classifyCrisis(text);
}

// ── Líneas de ayuda ──────────────────────────────────────────────────────
// Funciona para CUALQUIER país sin escribir números a mano:
//
//   1. País de la persona: el que escribió en su perfil (en cualquier idioma:
//      "Italia", "Italy", "Venezuela"…) o, si no, el de la zona horaria de su
//      teléfono (Europe/Rome -> IT), con la tabla oficial de zonas horarias.
//   2. Número de emergencias de su país, de data/lineas-ayuda.json (sale de la
//      base de datos de Android; se regenera con `npm run actualizar-lineas-ayuda`).
//   3. Enlace a findahelpline.com filtrado por su país: líneas de ayuda
//      especializadas y verificadas de ~180 países, que mantienen ellos.
//   4. En los mercados principales, además, su línea de crisis especializada,
//      verificada a mano (ESPECIALIZADAS, abajo).
//
// La tarjeta de la app y el prompt de la IA salen de aquí, así que siempre
// dicen lo mismo.
const ct = require("countries-and-timezones");
const DATOS = require("../data/lineas-ayuda.json");

const FINDAHELPLINE = new Set(DATOS.findahelpline);

// Líneas de crisis especializadas, verificadas a mano. Solo las de los
// mercados principales: para el resto de países, el enlace a findahelpline.
//   number: lo que se marca · display: cómo se muestra (si es distinto)
const ESPECIALIZADAS = {
  US: { number: "988", es: "Línea de crisis y prevención del suicidio", en: "Suicide & Crisis Lifeline" },
  CA: { number: "988", es: "Línea de crisis y prevención del suicidio", en: "Suicide Crisis Helpline" },
  MX: { number: "8009112000", display: "800 911 2000", es: "Línea de la Vida", en: "Línea de la Vida (crisis line)" },
  ES: { number: "024", es: "Línea de atención a la conducta suicida", en: "Suicide prevention line" },
  // Línea nacional, gratuita y 24 h desde el 10/09/2025 (psicólogos y
  // enfermeros de salud mental). Verificado en portugal.gov.pt.
  PT: { number: "1411", es: "Línea de prevención del suicidio", en: "Suicide prevention line" },
};

// País desconocido: 112 funciona en toda Europa y en muchos móviles del
// mundo; 911 en casi toda América.
const SIN_PAIS = [
  { number: "112", es: "Emergencias (Europa y muchos países)", en: "Emergencies (Europe and many countries)" },
  { number: "911", es: "Emergencias (América)", en: "Emergencies (Americas)" },
];

// ── Nombre del país escrito por la persona -> código ISO ──────────────────
// Se construye con los nombres oficiales en varios idiomas (Intl) para todos
// los países, más alias de uso común.
const ALIAS = {
  US: ["eeuu", "ee uu", "usa", "us", "u s a", "u s", "estados unidos de america", "america"],
  GB: ["uk", "u k", "inglaterra", "england", "escocia", "scotland", "gales", "wales", "gran bretana", "great britain", "britain"],
  NL: ["holanda", "holland"],
  KR: ["corea", "korea", "corea del sur"],
  DO: ["rd", "republica dominicana", "dominicana"],
  CZ: ["republica checa", "czech republic"],
  AE: ["emiratos", "emiratos arabes", "uae"],
  CD: ["congo kinshasa"],
};

const NOMBRES = (() => {
  const mapa = new Map();
  const codigos = Object.keys(DATOS.emergencias);
  for (const idioma of ["es", "en", "pt", "fr", "it", "de"]) {
    let nombres;
    try {
      nombres = new Intl.DisplayNames([idioma], { type: "region" });
    } catch {
      continue; // Node sin datos de ese idioma
    }
    for (const cc of codigos) {
      const n = normalizar(nombres.of(cc) || "");
      if (n && n !== cc.toLowerCase() && !mapa.has(n)) mapa.set(n, cc);
    }
  }
  for (const [cc, alias] of Object.entries(ALIAS)) {
    for (const a of alias) mapa.set(normalizar(a), cc);
  }
  // Los más largos primero: "guinea ecuatorial" antes que "guinea".
  return [...mapa.entries()].sort((a, b) => b[0].length - a[0].length);
})();

function paisDelTexto(texto) {
  const t = normalizar(texto);
  if (!t) return null;
  const exacto = NOMBRES.find(([n]) => n === t);
  if (exacto) return exacto[1];
  // "vivo en Italia", "Caracas, Venezuela": el nombre como palabras sueltas.
  // Los alias muy cortos ("us", "rd") solo valen si son el texto entero.
  const dentro = NOMBRES.find(
    ([n]) => n.length >= 4 && new RegExp(`(^| )${n}( |$)`).test(t)
  );
  return dentro ? dentro[1] : null;
}

// El país que escribió en su perfil manda; si no, la zona horaria de su
// teléfono. null si no hay forma de saberlo.
function paisDe(user = {}) {
  const porTexto = paisDelTexto(user.country || "");
  if (porTexto) return porTexto;
  const porZona = user.timezone ? ct.getCountryForTimezone(user.timezone) : null;
  return porZona ? porZona.id : null;
}

const nombreDelPais = (cc, locale = "es") => {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(cc) || cc;
  } catch {
    return cc;
  }
};

// Lo que ve la persona en la tarjeta de crisis (y lo único que puede decir
// la IA). `country` es el código ISO, o "OTRO" si no se sabe.
function helpLines(user = {}) {
  const locale = user.locale === "en" ? "en" : "es";
  const cc = paisDe(user);
  const fila = (l) => ({ number: l.number, display: l.display || l.number, label: l[locale] });

  const emergencias = cc && DATOS.emergencias[cc];
  if (!cc || !emergencias) {
    return {
      country: "OTRO",
      countryName: null,
      lines: SIN_PAIS.map(fila),
      link: {
        url: locale === "es" ? "https://findahelpline.com/es-ES" : "https://findahelpline.com",
        label: locale === "es" ? "Buscar una línea de ayuda" : "Find a helpline",
      },
    };
  }

  const nombre = nombreDelPais(cc, locale);
  const lines = [];
  if (ESPECIALIZADAS[cc]) lines.push(fila(ESPECIALIZADAS[cc]));
  lines.push(fila({ number: emergencias, es: "Emergencias", en: "Emergencies" }));

  const prefijo = locale === "es" ? "es-ES/" : "";
  const link = FINDAHELPLINE.has(cc)
    ? {
        url: `https://findahelpline.com/${prefijo}countries/${cc.toLowerCase()}/topics/suicidal-thoughts`,
        label: locale === "es" ? `Más líneas de ayuda en ${nombre}` : `More helplines in ${nombre}`,
      }
    : {
        url: `https://findahelpline.com/${prefijo}`.replace(/\/$/, ""),
        label: locale === "es" ? "Buscar una línea de ayuda" : "Find a helpline",
      };

  return { country: cc, countryName: nombre, lines, link };
}

// Lo que el Compañero (la IA) sabe de las líneas de ayuda: el país de la
// persona y lo MISMO que la app le muestra en la tarjeta. Va en el prompt de
// TODAS las respuestas, no solo cuando el regex detecta crisis: el
// clasificador corre en paralelo con la respuesta, así que la IA puede tener
// que hablar de ayuda sin que se le haya avisado. Sin esto la IA tira de
// memoria y adivina el país (dijo "si estás en España, el 024" a alguien en
// Portugal).
function lineasParaPrompt(user = {}) {
  const { countryName, lines } = helpLines({ ...user, locale: "es" });
  const numeros = lines.map((l) => `${l.display} (${l.label})`).join(" y ");
  const donde = countryName
    ? `La persona está en ${countryName}.`
    : "No sabemos en qué país está la persona: no lo supongas ni lo preguntes de entrada.";
  return (
    `Líneas de ayuda: ${donde} Si hace falta remitirla a ayuda, los ÚNICOS números ` +
    `que puedes mencionar son ${numeros}. Son los que la app le muestra debajo de tu ` +
    `mensaje, en una tarjeta con botones para llamar y un enlace a más líneas de ayuda ` +
    `de su país. Nunca des otros números ni los de otros países, aunque creas saberlos, ` +
    `y no escribas direcciones web: el enlace ya está en la tarjeta.`
  );
}

// Respuesta de reserva cuando la IA no contesta. Nunca una frase genérica.
function crisisReply(user = {}) {
  const { lines } = helpLines(user);
  const principal = lines[0];
  if (user.locale === "en") {
    return (
      "I'm here with you, and what you're feeling matters. You don't have to carry this alone. " +
      `Please call ${principal.display} now, or ask someone you trust to stay with you. ` +
      "Below you'll also find more helplines for where you are. " +
      "If you're in immediate danger, call emergency services."
    );
  }
  return (
    "Estoy aquí contigo, y lo que sientes importa. No tienes que cargar con esto en soledad. " +
    `Por favor, llama ahora al ${principal.display} o pide a alguien de confianza que se quede contigo. ` +
    "Aquí debajo tienes también más líneas de ayuda de donde estás. " +
    "Si estás en peligro inmediato, llama a emergencias."
  );
}

module.exports = {
  detectCrisis,
  classifyCrisis,
  isCrisis,
  helpLines,
  crisisReply,
  paisDe,
  lineasParaPrompt,
};
