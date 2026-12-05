// Un día del camino "tal como se edita": la forma que usan el panel de admin,
// la exportación a JSON y el seed. Es la misma forma que arma
// `seed/dailyContent.js`, más el número de día:
//
//   {
//     dayNumber: 12,
//     morningPrayer: { es, en },
//     reflection: { quote, reference, summary, body: [{ es, en }], closingPrayer, readingMinutes },
//     practice: { title, text, question },
//     task: { title, prompt },
//     nightReminder: { title, text },
//     nightPrayer: { es, en },
//   }
//
// En la base ese día son DOS documentos: un `DailyEntry` (las estaciones) y un
// `Devotional` (la Lección que abre la reflexión). Este módulo traduce entre
// una forma y la otra, para que nadie más tenga que saber cómo se reparte.
//
// Las comillas “ ” que la app muestra alrededor de oraciones y citas se ponen
// AQUÍ al guardar y se quitan al leer: quien escribe el texto no las teclea.

const DailyEntry = require("../model/DailyEntryModel");
const Devotional = require("../model/DevotionalModel");

const IDIOMAS = ["es", "en"];

// Títulos que el PDF repite en todos los días. Se usan cuando un día no trae
// el suyo.
const TITULOS = {
  practice: { es: "Práctica del día", en: "Practice of the day" },
  task: { es: "Tarea del día", en: "Task of the day" },
  nightReminder: { es: "Para descansar en Él", en: "To rest in Him" },
};

// ── Comillas ────────────────────────────────────────────────────
// Solo el par exterior, y solo si están las dos: hay textos que terminan con
// una cita propia (`…: “Esto es solo una sombra.”`) y esa comilla es suya.
const quitarComillas = (s = "") => {
  const t = String(s).trim();
  return t.length >= 2 && t.startsWith("“") && t.endsWith("”")
    ? t.slice(1, -1).trim()
    : t;
};
const ponerComillas = (s = "") => {
  const t = String(s).trim();
  return t ? `“${t}”` : "";
};

const mapa = (campo, fn) => ({
  es: fn(campo?.es || ""),
  en: fn(campo?.en || ""),
});
const sin = (campo) => mapa(campo, quitarComillas);
const con = (campo) => mapa(campo, ponerComillas);
const tal = (campo) => mapa(campo, (s) => s);

// ── Base → forma editable ───────────────────────────────────────
// `entry` y `devotional` pueden venir como documentos de Mongoose o `lean()`.
function aDia(entry, devotional) {
  const d = devotional || {};
  const quote = sin(d.quote);
  const cierre = sin(d.closingPrayer);
  // Cierre igual a la cita = "no tiene cierre propio": se devuelve vacío, así
  // si se cambia la cita el cierre la sigue en vez de quedarse con la vieja.
  const cierrePropio =
    cierre.es === quote.es && cierre.en === quote.en ? { es: "", en: "" } : cierre;
  return {
    dayNumber: entry.dayNumber,
    morningPrayer: sin(entry.morningPrayer),
    reflection: {
      quote,
      reference: tal(d.reference),
      summary: tal(entry.reflection?.summary),
      body: (d.body || []).map(tal),
      closingPrayer: cierrePropio,
      readingMinutes: d.readingMinutes || 3,
    },
    practice: {
      title: tal(entry.practice?.title),
      text: tal(entry.practice?.text),
      question: tal(entry.practice?.question),
    },
    task: {
      title: tal(entry.task?.title),
      prompt: tal(entry.task?.prompt),
    },
    nightReminder: {
      title: tal(entry.nightReminder?.title),
      text: sin(entry.nightReminder?.text),
    },
    nightPrayer: sin(entry.nightPrayer),
  };
}

// ── Forma editable → documentos ─────────────────────────────────
// Devuelve los campos de cada documento (sin `_id` ni enlaces): quien llama
// decide si crea o actualiza.
function aDocumentos(dia) {
  const r = dia.reflection;
  // El PDF no trae oración de cierre por reflexión: si no hay, cierra la cita.
  const cierre = r.closingPrayer?.es || r.closingPrayer?.en ? r.closingPrayer : r.quote;

  return {
    devotional: {
      dayNumber: dia.dayNumber,
      quote: con(r.quote),
      reference: tal(r.reference),
      readingMinutes: r.readingMinutes || 3,
      body: r.body.map(tal),
      closingPrayer: con(cierre),
      practice: { title: tal(dia.practice.title), text: tal(dia.practice.text) },
      type: "reflexion",
      tint: dia.dayNumber % 2 === 1 ? "sky" : "rose",
    },
    entry: {
      dayNumber: dia.dayNumber,
      morningPrayer: con(dia.morningPrayer),
      reflection: { summary: tal(r.summary) },
      practice: {
        title: tal(dia.practice.title),
        text: tal(dia.practice.text),
        question: tal(dia.practice.question),
      },
      task: { title: tal(dia.task.title), prompt: tal(dia.task.prompt) },
      nightReminder: {
        title: tal(dia.nightReminder.title),
        text: con(dia.nightReminder.text),
      },
      nightPrayer: con(dia.nightPrayer),
    },
  };
}

// ── Validación ──────────────────────────────────────────────────
// Campos que no pueden quedar vacíos en español. Los demás (referencia,
// pregunta de la práctica, oración de cierre) son opcionales.
const OBLIGATORIOS = [
  ["morningPrayer", "Oración de la mañana"],
  ["reflection.quote", "Cita de la reflexión"],
  ["reflection.summary", "Resumen de la reflexión"],
  ["practice.text", "Texto de la práctica"],
  ["task.prompt", "Consigna de la tarea"],
  ["nightReminder.text", "Recordatorio de la noche"],
  ["nightPrayer", "Oración de la noche"],
];

const leer = (obj, ruta) => ruta.split(".").reduce((o, k) => o?.[k], obj);

const texto = (v) => (typeof v === "string" ? v.trim() : "");
const loc = (v) => ({ es: texto(v?.es), en: texto(v?.en) });

// Limpia lo que llega del panel: se queda solo con los campos conocidos,
// recorta espacios, quita párrafos vacíos y rellena títulos por defecto.
// Si falta el inglés de un texto, usa el español: la app nunca debe mostrar
// un hueco a quien la tiene en inglés.
//
// Devuelve { dia, errores, sinIngles }.
function normalizar(input = {}, dayNumber) {
  const r = input.reflection || {};
  const titulo = (v, def) => {
    const t = loc(v);
    return { es: t.es || def.es, en: t.en || def.en };
  };

  const dia = {
    dayNumber,
    morningPrayer: loc(input.morningPrayer),
    reflection: {
      quote: loc(r.quote),
      reference: loc(r.reference),
      summary: loc(r.summary),
      body: (Array.isArray(r.body) ? r.body : [])
        .map(loc)
        .filter((p) => p.es || p.en),
      closingPrayer: loc(r.closingPrayer),
      readingMinutes: Math.min(60, Math.max(1, parseInt(r.readingMinutes, 10) || 3)),
    },
    practice: {
      title: titulo(input.practice?.title, TITULOS.practice),
      text: loc(input.practice?.text),
      question: loc(input.practice?.question),
    },
    task: {
      title: titulo(input.task?.title, TITULOS.task),
      prompt: loc(input.task?.prompt),
    },
    nightReminder: {
      title: titulo(input.nightReminder?.title, TITULOS.nightReminder),
      text: loc(input.nightReminder?.text),
    },
    nightPrayer: loc(input.nightPrayer),
  };

  const errores = OBLIGATORIOS.filter(([ruta]) => !leer(dia, ruta).es).map(
    ([, nombre]) => `${nombre}: falta el texto en español.`
  );
  if (!dia.reflection.body.length) {
    errores.push("Reflexión: hace falta al menos un párrafo.");
  }

  // Rellena el inglés que falte con el español, y cuenta cuántos fueron.
  let sinIngles = 0;
  const rellenar = (campo) => {
    if (campo && campo.es && !campo.en) {
      campo.en = campo.es;
      sinIngles++;
    }
  };
  OBLIGATORIOS.forEach(([ruta]) => rellenar(leer(dia, ruta)));
  [dia.reflection.reference, dia.reflection.closingPrayer, dia.practice.question]
    .concat(dia.reflection.body)
    .forEach(rellenar);

  return { dia, errores, sinIngles };
}

// ── Lectura de toda la base ─────────────────────────────────────
async function todosLosDias() {
  const [entries, devotionals] = await Promise.all([
    DailyEntry.find().sort({ dayNumber: 1 }).lean(),
    Devotional.find().lean(),
  ]);
  const porId = new Map(devotionals.map((d) => [String(d._id), d]));
  const porDia = new Map(devotionals.map((d) => [d.dayNumber, d]));
  return entries.map((e) =>
    aDia(e, porId.get(String(e.reflection?.devotional)) || porDia.get(e.dayNumber))
  );
}

module.exports = {
  IDIOMAS,
  TITULOS,
  aDia,
  aDocumentos,
  normalizar,
  todosLosDias,
  quitarComillas,
};
