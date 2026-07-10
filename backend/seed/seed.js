// Siembra datos bilingües (es/en) para empezar: biblioteca de devocionales,
// el "camino de hoy" y avisos. El contenido definitivo lo dará la clienta;
// esto reemplaza los mocks del prototipo por datos reales en Mongo.
//
//   node backend/seed/seed.js
require("dotenv").config();
const colors = require("colors");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Devotional = require("../model/DevotionalModel");
const DailyEntry = require("../model/DailyEntryModel");
const Notification = require("../model/NotificationModel");

const L = (es, en) => ({ es, en });

// ── Biblioteca (del más reciente al más antiguo) ────────────────
const library = [
  ["No son las circunstancias, sino la mirada", "It's not the circumstances, but the way we see", "Romanos 12:2", "rose", "reflexion"],
  ["Los caminos del Señor son rectos", "The ways of the Lord are right", "Oseas 14:9", "sky", "reflexion"],
  ["La espera también es un lugar sagrado", "Waiting is also a sacred place", "Salmo 27:14", "rose", "practica"],
  ["Nunca caminas solo", "You never walk alone", "Josué 1:9", "sky", "reflexion"],
  ["Soltar el peso de entenderlo todo", "Letting go of the need to understand", "Proverbios 3:5", "rose", "tarea"],
  ["Descansar en Su presencia", "Resting in His presence", "Mateo 11:28", "sky", "reflexion"],
  ["Una palabra para empezar el día", "A word to begin the day", "Lamentaciones 3:23", "rose", "reflexion"],
  ["Cuando el miedo toca la puerta", "When fear knocks at the door", "Isaías 41:10", "sky", "reflexion"],
  ["El perdón que libera a quien lo da", "The forgiveness that frees the giver", "Colosenses 3:13", "rose", "tarea"],
  ["Sembrar en tierra de paciencia", "Sowing in the soil of patience", "Gálatas 6:9", "sky", "practica"],
  ["La paz que el mundo no da", "The peace the world cannot give", "Juan 14:27", "rose", "reflexion"],
  ["Volver siempre es posible", "Coming back is always possible", "Lucas 15:20", "sky", "reflexion"],
  ["Gratitud por lo pequeño", "Gratitude for the small things", "Salmo 100:4", "rose", "practica"],
  ["Tu fuerza se renueva al esperar", "Your strength renews as you wait", "Isaías 40:31", "sky", "reflexion"],
  ["Caminar en la luz", "Walking in the light", "1 Juan 1:7", "rose", "reflexion"],
  ["Lo que se ve y lo que permanece", "What is seen and what remains", "2 Corintios 4:18", "sky", "reflexion"],
  ["Pedir con humildad", "Asking with humility", "Santiago 4:6", "rose", "tarea"],
  ["El pastor que no te deja", "The shepherd who never leaves", "Salmo 23:1", "sky", "reflexion"],
  ["Confiar en el tiempo de Dios", "Trusting God's timing", "Eclesiastés 3:1", "rose", "reflexion"],
  ["Una nueva oportunidad", "A new opportunity", "Filipenses 3:13", "sky", "reflexion"],
  ["El amor que todo lo cubre", "The love that covers all", "1 Corintios 13:7", "rose", "reflexion"],
  ["Quietud para escuchar", "Stillness to listen", "Salmo 46:10", "sky", "practica"],
  ["No temas, yo te sostengo", "Do not fear, I hold you", "Isaías 41:13", "rose", "reflexion"],
  ["El primer paso del camino", "The first step of the path", "Jeremías 29:11", "sky", "reflexion"],
];

const genericBody = [
  L(
    "Muchas veces aparece un imprevisto y sentimos que algo salió mal. Sin embargo, cada situación puede ser una invitación a mirar desde otro lugar.",
    "Often something unexpected arrives and we feel that something went wrong. Yet every situation can be an invitation to look from another place."
  ),
  L(
    "Tal vez no necesitamos una explicación inmediata, sino aprender a confiar. Hay cosas que solo cobran sentido cuando miramos hacia atrás.",
    "Perhaps we don't need an immediate explanation, but to learn to trust. Some things only make sense when we look back."
  ),
  L(
    "Hoy recuerda que no tienes que cargar con el peso de entenderlo todo.",
    "Today, remember that you don't have to carry the weight of understanding everything."
  ),
];

// Contenido completo del devocional de HOY (pantalla "Lección").
const todayBody = [
  L(
    "Muchas veces aparece un imprevisto y sentimos que algo salió mal, que alguien nos falló o que nosotros mismos no fuimos suficientes. Sin embargo, cada situación puede ser una invitación a mirar desde otro lugar.",
    "Often something unexpected happens and we feel that something went wrong, that someone failed us, or that we ourselves were not enough. And yet, every situation can be an invitation to look from another place."
  ),
  L(
    "Tal vez no necesitamos encontrar una explicación inmediata, sino aprender a confiar. Hay acontecimientos que solo cobran sentido cuando miramos hacia atrás y descubrimos que nos estaban guiando hacia algo mejor.",
    "Perhaps we don't need to find an immediate explanation, but to learn to trust. There are events that only make sense when we look back and discover they were guiding us toward something better."
  ),
  L(
    "Hoy recuerda que no tienes que cargar con el peso de entenderlo todo. Puedes simplemente decir:",
    "Today, remember that you don't have to carry the weight of understanding everything. You can simply say:"
  ),
];

async function run() {
  await connectDB();
  await Promise.all([
    Devotional.deleteMany({}),
    DailyEntry.deleteMany({}),
    Notification.deleteMany({}),
  ]);

  const now = Date.now();
  const docs = library.map(([es, en, ref, tint, type], i) => ({
    order: library.length - i,
    date: new Date(now - i * 24 * 60 * 60 * 1000),
    quote: L(`“${es}”`, `“${en}”`),
    reference: ref,
    readingMinutes: 3,
    tint,
    type,
    body: i === 0 ? todayBody : genericBody,
    closingPrayer:
      i === 0
        ? L(
            "“No sé para qué es esto, pero elijo creer que Dios lo usará para mi crecimiento y para mi paz.”",
            "“I don't know what this is for, but I choose to believe God will use it for my growth and my peace.”"
          )
        : L(
            "“Elijo confiar, aunque todavía no lo entienda.”",
            "“I choose to trust, even when I don't yet understand.”"
          ),
    practice: {
      title: L("Práctica del día", "Practice of the day"),
      text: L(
        "Cuando algo no salga como esperabas, evita reaccionar de inmediato. Regálate un minuto de silencio y pregúntate: ¿Cómo vería Jesús esta situación?",
        "When something doesn't go as you hoped, avoid reacting right away. Give yourself a minute of silence and ask: How would Jesus see this situation?"
      ),
    },
  }));

  const inserted = await Devotional.insertMany(docs);
  const todayDevotional = inserted[0];

  // Clave del día de hoy (YYYY-MM-DD, hora local).
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

  await DailyEntry.create({
    day,
    date: d,
    morningPrayer: L(
      "“Jesús, hoy camino de Tu mano. Te entrego mis pensamientos, mis palabras y cada encuentro que tenga…”",
      "“Jesus, today I walk holding Your hand. I give You my thoughts, my words, and every encounter I have…”"
    ),
    reflection: {
      devotional: todayDevotional._id,
      summary: L(
        "No son las circunstancias las que deciden cómo vivimos el día, sino la interpretación que hacemos de ellas.",
        "It is not the circumstances that decide how we live the day, but the interpretation we give them."
      ),
    },
    practice: {
      title: L("Un minuto de silencio", "A minute of silence"),
      text: L(
        "Cuando algo no salga como esperabas, no reacciones de inmediato. Respira y pregúntate:",
        "When something doesn't go as you hoped, don't react right away. Breathe and ask yourself:"
      ),
      question: L(
        "¿Cómo vería Jesús esta situación?",
        "How would Jesus see this situation?"
      ),
    },
    task: {
      title: L("Una mirada al pasado", "A look at the past"),
      prompt: L(
        "Recuerda algo que viviste como un problema. Escribe cómo, con el tiempo, te trajo un aprendizaje o una nueva oportunidad.",
        "Recall something you experienced as a problem. Write how, over time, it brought you a lesson or a new opportunity."
      ),
    },
    nightReminder: {
      title: L("Para descansar en Él", "To rest in Him"),
      text: L(
        "“No necesito entender el camino para confiar en Quien me guía.”",
        "“I don't need to understand the path to trust the One who guides me.”"
      ),
    },
  });

  const notifs = [
    ["sun", "gold", L("Tu cielo de hoy te espera.", "Your sky is waiting today."), L("Una palabra nueva y un momento de paz para empezar.", "A new word and a moment of peace to begin.")],
    ["book", "sky", L("Reflexión del día", "Reflection of the day"), L("“No son las circunstancias, sino la mirada con que las recibes.”", "“It's not the circumstances, but the way you receive them.”")],
    ["heart", "rose", L("Doce días caminando con Él.", "Twelve days walking with Him."), L("Un camino sereno. Te estás cuidando.", "A serene path. You are caring for yourself.")],
    ["moon", "earth", L("Antes de descansar", "Before you rest"), L("No necesitas entender el camino para confiar en Quien te guía.", "You don't need to understand the path to trust the One who guides you.")],
    ["feather", "leaf", L("Tu tarea quedó guardada", "Your task was saved"), L("Cada experiencia puede volverse una puerta hacia más paz.", "Every experience can become a door to more peace.")],
  ];
  await Notification.insertMany(
    notifs.map(([icon, tint, title, body]) => ({ icon, tint, title, body }))
  );

  console.log(
    `Seed listo: ${inserted.length} devocionales, 1 camino del día, ${notifs.length} avisos.`
      .green
  );
  await mongoose.connection.close();
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
