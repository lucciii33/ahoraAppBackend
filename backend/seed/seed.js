// Siembra el contenido bilingüe (es/en) de AHORA a partir de `dailyContent.js`.
// El contenido va NUMERADO, no fechado: la posición en el array es el número
// de día (Día 1, Día 2, Día 3…) y cada persona lo recorre desde su propio
// Día 1 a su ritmo (ver `services/journey.js`). Además, por cada día se crea
// un devocional (la "Lección") que la reflexión enlaza, y que alimenta la
// biblioteca de "Devocionales".
//
// Para agregar días nuevos basta con añadirlos al final de `days` y volver a
// sembrar: quien iba por el Día 12 sigue por el Día 12.
//
//   node backend/seed/seed.js      (o:  npm run seed)
require("dotenv").config();
const colors = require("colors");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Devotional = require("../model/DevotionalModel");
const DailyEntry = require("../model/DailyEntryModel");
const Notification = require("../model/NotificationModel");
const Progress = require("../model/ProgressModel");
const { days, L } = require("./dailyContent");

// Borra la colección entera en vez de vaciarla, para que Mongo reconstruya
// los índices desde el esquema actual. Vaciar con deleteMany dejaría vivo el
// índice único sobre el antiguo campo `day` de DailyEntry, y como los
// documentos nuevos ya no lo traen, el segundo insert chocaría con
// `day: null` duplicado.
async function recrear(Model) {
  try {
    await Model.collection.drop();
  } catch (err) {
    if (err.codeName !== "NamespaceNotFound") throw err; // aún no existía
  }
  await Model.createIndexes();
}

// El camino de cada persona vive en Progress, que NO se borra. Las filas
// creadas antes de numerar el contenido no tienen `dayNumber`: se lo
// asignamos en orden de fecha para que retomen donde iban.
async function migrarProgresoSinNumerar() {
  const usuarios = await Progress.distinct("user", { dayNumber: { $exists: false } });
  for (const user of usuarios) {
    const filas = await Progress.find({ user }).sort({ day: 1 }).select("_id");
    await Promise.all(
      filas.map((fila, i) =>
        Progress.updateOne({ _id: fila._id }, { $set: { dayNumber: i + 1 } })
      )
    );
  }
  return usuarios.length;
}

async function run() {
  await connectDB();
  await recrear(Devotional);
  await recrear(DailyEntry);
  await recrear(Notification);
  const migrados = await migrarProgresoSinNumerar();

  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const dayNumber = i + 1; // Día 1, Día 2, Día 3…

    // 1) Devocional del día (la "Lección" que abre la reflexión).
    const devotional = await Devotional.create({
      dayNumber,
      quote: L(`“${d.reflection.quote.es}”`, `“${d.reflection.quote.en}”`),
      reference: d.reflection.reference || "",
      readingMinutes: 3,
      tint: i % 2 === 0 ? "sky" : "rose",
      type: "reflexion",
      body: d.reflection.body,
      closingPrayer: L(
        `“${d.reflection.closingPrayer.es}”`,
        `“${d.reflection.closingPrayer.en}”`
      ),
      practice: {
        title: d.practice.title,
        text: d.practice.text,
      },
    });

    // 2) El camino del día, enlazando la reflexión a su devocional.
    await DailyEntry.create({
      dayNumber,
      morningPrayer: L(`“${d.morningPrayer.es}”`, `“${d.morningPrayer.en}”`),
      reflection: {
        devotional: devotional._id,
        summary: d.reflection.summary,
      },
      practice: d.practice,
      task: d.task,
      nightReminder: {
        title: d.nightReminder.title,
        text: L(`“${d.nightReminder.text.es}”`, `“${d.nightReminder.text.en}”`),
      },
      nightPrayer: L(`“${d.nightPrayer.es}”`, `“${d.nightPrayer.en}”`),
    });
  }

  // Avisos de ejemplo para la campana.
  const notifs = [
    ["sun", "gold", L("Tu cielo de hoy te espera.", "Your sky is waiting today."), L("Una palabra nueva y un momento de paz para empezar.", "A new word and a moment of peace to begin.")],
    ["book", "sky", L("Reflexión del día", "Reflection of the day"), L("“No son las circunstancias, sino la mirada con que las recibes.”", "“It's not the circumstances, but the way you receive them.”")],
    ["moon", "earth", L("Antes de descansar", "Before you rest"), L("No necesitas entender el camino para confiar en Quien te guía.", "You don't need to understand the path to trust the One who guides you.")],
    ["feather", "leaf", L("Tu tarea quedó guardada", "Your task was saved"), L("Cada experiencia puede volverse una puerta hacia más paz.", "Every experience can become a door to more peace.")],
  ];
  await Notification.insertMany(
    notifs.map(([icon, tint, title, body]) => ({ icon, tint, title, body }))
  );

  console.log(
    `Seed listo: camino del Día 1 al Día ${days.length}, ${days.length} devocionales, ${notifs.length} avisos.` +
      (migrados ? ` Progreso numerado para ${migrados} usuario(s).` : "")
      .green
  );
  await mongoose.connection.close();
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
