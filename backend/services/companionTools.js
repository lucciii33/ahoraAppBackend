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

// Lo que devuelven las tools lo lee el modelo antes de responder, así que va
// en el idioma de la persona: si el material llega en castellano, es fácil que
// se le cuelen palabras sueltas en una respuesta en inglés.
const ESTACIONES = {
  es: {
    oracion: "oración de la mañana",
    reflexion: "reflexión del día",
    practica: "práctica del día",
    tarea: "tarea escrita",
    recordatorio: "recordatorio de la noche",
  },
  en: {
    oracion: "morning prayer",
    reflexion: "reflection of the day",
    practica: "practice of the day",
    tarea: "written task",
    recordatorio: "night reminder",
  },
};

// Etiquetas de las líneas que se le pasan al modelo.
const ETIQUETAS = {
  es: {
    camino: (n) => `Camino del día ${n} de esta persona:`,
    oracion: "Oración de la mañana",
    reflexion: "Reflexión",
    practica: "Práctica",
    preguntaPractica: "Pregunta de la práctica",
    tarea: "Tarea",
    recordatorio: "Recordatorio de la noche",
    oracionNoche: "Oración de la noche",
    hechas: (l) => `Ya completó hoy: ${l}.`,
    ningunaHecha: "Hoy todavía no ha completado ninguna estación.",
    pendientes: (l) => `Le queda pendiente: ${l}.`,
    todoHecho: "Ha completado todo el camino de hoy.",
    escrito: (t) => `Lo que escribió en su tarea: «${t}»`,
    sinContenido: "Todavía no hay contenido sembrado para el camino de hoy.",
    vacio: "La consulta está vacía.",
    sinResultados: (q) =>
      `No hay devocionales que hablen de «${q}» en la biblioteca.`,
    practicaAsociada: "Práctica asociada",
  },
  en: {
    camino: (n) => `This person's day ${n} of the path:`,
    oracion: "Morning prayer",
    reflexion: "Reflection",
    practica: "Practice",
    preguntaPractica: "Practice question",
    tarea: "Task",
    recordatorio: "Night reminder",
    oracionNoche: "Night prayer",
    hechas: (l) => `Already completed today: ${l}.`,
    ningunaHecha: "They have not completed any station today yet.",
    pendientes: (l) => `Still pending: ${l}.`,
    todoHecho: "They have completed the whole path for today.",
    escrito: (t) => `What they wrote in their task: «${t}»`,
    sinContenido: "There is no content seeded for today's path yet.",
    vacio: "The query is empty.",
    sinResultados: (q) => `No devotionals in the library talk about «${q}».`,
    practicaAsociada: "Related practice",
  },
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
  // el progreso más reciente por FECHA — que es el de hoy si ya abrió la app —
  // y NO creamos ninguno: hablar con el Compañero no debe hacer avanzar el
  // camino. Así el contenido y las estaciones vienen del mismo día. (Por fecha
  // y no por número: al repetir el camino, hoy puede ser el Día 3 después del 35.)
  const progress = await Progress.findOne({ user: user._id }).sort({ day: -1 });

  const T = ETIQUETAS[locale];
  const nombres = ESTACIONES[locale];

  const entry = await entryForDay(progress?.dayNumber || 1);
  if (!entry) return T.sinContenido;

  const s = progress?.stations || {};
  const hechas = Object.keys(nombres).filter((k) => s[k]);
  const pendientes = Object.keys(nombres).filter((k) => !s[k]);

  const lineas = [
    T.camino(entry.dayNumber),
    `- ${T.oracion}: ${L(entry.morningPrayer, locale)}`,
    `- ${T.reflexion}: ${L(entry.reflection?.summary, locale)}`,
    `- ${T.practica} «${L(entry.practice?.title, locale)}»: ${L(entry.practice?.text, locale)}`,
  ];

  const pregunta = L(entry.practice?.question, locale);
  if (pregunta) lineas.push(`  ${T.preguntaPractica}: ${pregunta}`);

  lineas.push(
    `- ${T.tarea} «${L(entry.task?.title, locale)}»: ${L(entry.task?.prompt, locale)}`,
    `- ${T.recordatorio}: ${L(entry.nightReminder?.text, locale)}`
  );

  const nocturna = L(entry.nightPrayer, locale);
  if (nocturna) lineas.push(`- ${T.oracionNoche}: ${nocturna}`);

  lineas.push(
    "",
    hechas.length
      ? T.hechas(hechas.map((k) => nombres[k]).join(", "))
      : T.ningunaHecha,
    pendientes.length
      ? T.pendientes(pendientes.map((k) => nombres[k]).join(", "))
      : T.todoHecho
  );

  const escrito = (progress?.taskText || "").trim();
  if (escrito) lineas.push("", T.escrito(escrito));

  return lineas.join("\n");
}

// ── buscar_devocional ───────────────────────────────────────────
async function buscarDevocional(consulta, user) {
  const locale = user.locale === "en" ? "en" : "es";
  const T = ETIQUETAS[locale];
  const texto = String(consulta || "").trim();
  if (!texto) return T.vacio;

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
      { "reference.es": rx },
      { "reference.en": rx },
    ],
  })
    .sort({ dayNumber: -1 })
    .limit(3);

  if (!items.length) return T.sinResultados(texto);

  return items
    .map((d, i) => {
      const cuerpo = (d.body || []).map((p) => L(p, locale)).join(" ");
      const recorte = cuerpo.length > 600 ? cuerpo.slice(0, 600).trim() + "…" : cuerpo;
      return [
        `${i + 1}. «${L(d.quote, locale)}»${L(d.reference, locale) ? ` — ${L(d.reference, locale)}` : ""}`,
        recorte,
        `${T.practicaAsociada}: ${L(d.practice?.text, locale)}`,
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
