// Siembra el contenido bilingüe (es/en) de AHORA a partir de `dailyContent.js`.
// Cada día del array se coloca en una fecha consecutiva: Día 1 → hoy,
// Día 2 → mañana, Día 3 → pasado mañana… Además, por cada día se crea un
// devocional (la "Lección") que la reflexión enlaza, y que alimenta la
// biblioteca de "Devocionales".
//
//   node backend/seed/seed.js      (o:  npm run seed)
require("dotenv").config();
const colors = require("colors");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Devotional = require("../model/DevotionalModel");
const DailyEntry = require("../model/DailyEntryModel");
const Notification = require("../model/NotificationModel");
const { days, L } = require("./dailyContent");

// Clave YYYY-MM-DD (hora local) para una fecha.
const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

async function run() {
  await connectDB();
  await Promise.all([
    Devotional.deleteMany({}),
    DailyEntry.deleteMany({}),
    Notification.deleteMany({}),
  ]);

  const today = new Date();

  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const date = new Date(today);
    date.setDate(today.getDate() + i); // Día 1 = hoy, Día 2 = mañana, …

    // 1) Devocional del día (la "Lección" que abre la reflexión).
    const devotional = await Devotional.create({
      order: i + 1, // más alto = más reciente en la biblioteca
      date,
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
      day: dayKey(date),
      date,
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
    `Seed listo: ${days.length} días del camino (hoy → +${days.length - 1}), ${days.length} devocionales, ${notifs.length} avisos.`
      .green
  );
  await mongoose.connection.close();
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
