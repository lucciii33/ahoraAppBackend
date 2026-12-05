// Siembra el contenido bilingüe (es/en) de AHORA en una base VACÍA.
//
// Desde que existe el panel de admin (/admin), la base es la fuente de verdad:
// la clienta edita ahí y la app lo lee directo. Por eso este script se niega
// a correr si ya hay días sembrados — volver a sembrar borraría lo que ella
// escribió. Sirve para montar una base nueva (local, pruebas, otro entorno).
//
// De dónde saca los días:
//   · por defecto, de `content.json` (el PDF original, vía `dailyContent.js`);
//   · con --from, de una exportación (`npm run export-content`), que ya trae
//     cada día con su número y es la copia al día de lo que hay en la base.
//
// --force borra y vuelve a sembrar aunque haya contenido, pero ANTES guarda
// una exportación en `seed/exports/`, para que nada se pierda.
//
//   npm run seed
//   npm run seed -- --from backend/seed/exports/contenido-2026-12-05.json
//   npm run seed -- --force
require("dotenv").config();
const colors = require("colors");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Devotional = require("../model/DevotionalModel");
const DailyEntry = require("../model/DailyEntryModel");
const Notification = require("../model/NotificationModel");
const Progress = require("../model/ProgressModel");
const fs = require("node:fs");
const path = require("node:path");
const { L } = require("./dailyContent");
const { aDocumentos } = require("../services/content");
const { exportar } = require("../scripts/export-content");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const FROM = args.includes("--from") ? args[args.indexOf("--from") + 1] : null;

// Los días a sembrar, ya numerados (1, 2, 3…).
function diasASembrar() {
  if (!FROM) {
    return require("./dailyContent").days.map((d, i) => ({ ...d, dayNumber: i + 1 }));
  }
  const archivo = JSON.parse(fs.readFileSync(path.resolve(FROM), "utf8"));
  const dias = [...(archivo.days || [])].sort((a, b) => a.dayNumber - b.dayNumber);
  dias.forEach((d, i) => {
    if (d.dayNumber !== i + 1) {
      throw new Error(`${FROM}: los días deben ir seguidos desde el 1 (falta el Día ${i + 1}).`);
    }
  });
  return dias;
}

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
  const days = diasASembrar();
  await connectDB();

  const yaHay = await DailyEntry.countDocuments();
  if (yaHay && !FORCE) {
    console.log(
      `La base ya tiene ${yaHay} días de contenido: no se siembra para no borrar ` +
        `lo editado en el panel. Si de verdad quieres reemplazarlo, usa --force ` +
        `(antes guarda una copia en seed/exports/).`.yellow
    );
    await mongoose.connection.close();
    process.exit(1);
  }
  if (yaHay) {
    const sello = new Date().toISOString().replace(/[:.]/g, "-");
    const { ruta, dias } = await exportar(
      path.join(__dirname, "exports", `antes-de-sembrar-${sello}.json`)
    );
    console.log(`--force: copia de ${dias} días guardada en ${path.relative(process.cwd(), ruta)}`.cyan);
  }

  await recrear(Devotional);
  await recrear(DailyEntry);
  await recrear(Notification);
  const migrados = await migrarProgresoSinNumerar();

  for (const dia of days) {
    const docs = aDocumentos(dia);
    // 1) Devocional del día (la "Lección" que abre la reflexión).
    const devotional = await Devotional.create(docs.devotional);
    // 2) El camino del día, enlazando la reflexión a su devocional.
    await DailyEntry.create({
      ...docs.entry,
      reflection: { ...docs.entry.reflection, devotional: devotional._id },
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
