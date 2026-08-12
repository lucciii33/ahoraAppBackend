const Devotional = require("../model/DevotionalModel");
const Progress = require("../model/ProgressModel");
const { entryForDay, diaAlcanzado } = require("./journey");

// Tools que el Compañero puede usar para hablar desde el contenido real de la
// app en vez de improvisar. Consultan Mongo directamente (mismo proceso, sin
// red): `seed/dailyContent.js` es solo la semilla, la verdad vive en la base.

// Texto localizado de un campo { es, en }.
const L = (field, locale = "es") => {
  if (!field) return "";
  if (typeof field === "string") return field;
  return field[locale] || field.es || field.en || "";
};

const ESTACIONES = {
  oracion: "oración de la mañana",
  reflexion: "reflexión del día",
  practica: "práctica del día",
  tarea: "tarea escrita",
  recordatorio: "recordatorio de la noche",
};

// Escapa la entrada del modelo antes de meterla en una RegExp.
const escaparRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Las descripciones dicen CUÁNDO llamar a la tool, no solo qué hace: es lo que
// más sube la tasa de uso correcto.
const definitions = [
  {
    name: "camino_de_hoy",
    description:
      "Consulta el camino devocional de hoy de esta persona: la oración de la mañana, la reflexión, la práctica, la tarea escrita y el recordatorio de la noche, además de qué estaciones ya completó y qué escribió en su tarea. Úsala cuando la persona hable de su día, de su práctica, de su tarea o de lo que le tocó hoy, y siempre que quieras acompañarla desde lo que ya está viviendo en la app en vez de responder en abstracto.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "buscar_devocional",
    description:
      "Busca en la biblioteca de devocionales de AHORA por tema o palabra clave (ansiedad, perdón, descanso, miedo, gratitud, control…). Devuelve la cita, la referencia y un fragmento del texto. Úsala cuando la persona traiga un tema concreto y quieras ofrecerle una palabra del material de la app.",
    input_schema: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "Tema o palabra clave a buscar en los devocionales",
        },
      },
      required: ["consulta"],
    },
  },
];

// ── camino_de_hoy ───────────────────────────────────────────────
async function caminoDeHoy(user) {
  const locale = user.locale === "en" ? "en" : "es";

  // El camino va por días recorridos, no por fecha (ver `journey.js`). Leemos
  // el último progreso de la persona — que es el de hoy si ya abrió la app —
  // y NO creamos ninguno: hablar con el Compañero no debe hacer avanzar el
  // camino. Así el contenido y las estaciones vienen del mismo día.
  const progress = await Progress.findOne({ user: user._id }).sort({
    dayNumber: -1,
  });

  const entry = await entryForDay(progress?.dayNumber || 1);
  if (!entry) {
    return "Todavía no hay contenido sembrado para el camino de hoy.";
  }

  const s = progress?.stations || {};
  const hechas = Object.keys(ESTACIONES).filter((k) => s[k]);
  const pendientes = Object.keys(ESTACIONES).filter((k) => !s[k]);

  const lineas = [
    `Camino del día ${entry.dayNumber} de esta persona:`,
    `- Oración de la mañana: ${L(entry.morningPrayer, locale)}`,
    `- Reflexión: ${L(entry.reflection?.summary, locale)}`,
    `- Práctica «${L(entry.practice?.title, locale)}»: ${L(entry.practice?.text, locale)}`,
  ];

  const pregunta = L(entry.practice?.question, locale);
  if (pregunta) lineas.push(`  Pregunta de la práctica: ${pregunta}`);

  lineas.push(
    `- Tarea «${L(entry.task?.title, locale)}»: ${L(entry.task?.prompt, locale)}`,
    `- Recordatorio de la noche: ${L(entry.nightReminder?.text, locale)}`
  );

  const nocturna = L(entry.nightPrayer, locale);
  if (nocturna) lineas.push(`- Oración de la noche: ${nocturna}`);

  lineas.push(
    "",
    hechas.length
      ? `Ya completó hoy: ${hechas.map((k) => ESTACIONES[k]).join(", ")}.`
      : "Hoy todavía no ha completado ninguna estación.",
    pendientes.length
      ? `Le queda pendiente: ${pendientes.map((k) => ESTACIONES[k]).join(", ")}.`
      : "Ha completado todo el camino de hoy."
  );

  const escrito = (progress?.taskText || "").trim();
  if (escrito) lineas.push("", `Lo que escribió en su tarea: «${escrito}»`);

  return lineas.join("\n");
}

// ── buscar_devocional ───────────────────────────────────────────
async function buscarDevocional(consulta, user) {
  const locale = user.locale === "en" ? "en" : "es";
  const texto = String(consulta || "").trim();
  if (!texto) return "La consulta está vacía.";

  // Solo buscamos en lo que la persona ya recorrió: el Compañero no debe
  // adelantarle una reflexión de un día al que todavía no ha llegado.
  const alcanzado = await diaAlcanzado(user._id);

  const rx = new RegExp(escaparRegex(texto), "i");
  const items = await Devotional.find({
    dayNumber: { $lte: alcanzado },
    $or: [
      { "quote.es": rx },
      { "quote.en": rx },
      { "body.es": rx },
      { "body.en": rx },
      { "practice.text.es": rx },
      { "practice.text.en": rx },
      { reference: rx },
    ],
  })
    .sort({ dayNumber: -1 })
    .limit(3);

  if (!items.length) {
    return `No hay devocionales que hablen de «${texto}» en la biblioteca.`;
  }

  return items
    .map((d, i) => {
      const cuerpo = (d.body || []).map((p) => L(p, locale)).join(" ");
      const recorte = cuerpo.length > 600 ? cuerpo.slice(0, 600).trim() + "…" : cuerpo;
      return [
        `${i + 1}. «${L(d.quote, locale)}»${d.reference ? ` — ${d.reference}` : ""}`,
        recorte,
        `Práctica asociada: ${L(d.practice?.text, locale)}`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

// Ejecuta una tool y devuelve el cuerpo del tool_result. Nunca lanza: un fallo
// vuelve al modelo como error para que pueda seguir la conversación.
async function run(name, input = {}, user) {
  try {
    if (name === "camino_de_hoy") {
      return { content: await caminoDeHoy(user) };
    }
    if (name === "buscar_devocional") {
      return { content: await buscarDevocional(input.consulta, user) };
    }
    return { content: `Tool desconocida: ${name}`, is_error: true };
  } catch (err) {
    console.error(`Tool ${name} falló:`, err.message);
    return { content: "No pude consultar ese dato ahora mismo.", is_error: true };
  }
}

module.exports = { definitions, run };
