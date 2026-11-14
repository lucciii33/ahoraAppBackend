// Deja lista la base de datos de prueba antes de la corrida diaria de tests
// en el simulador (CI).
//
// Los tests del CI no crean usuarios: todos usan la misma cuenta fija. Este
// script la crea si no existe y le borra lo que dejó la corrida anterior
// (progreso, racha, conversaciones, nombre e idioma cambiados), para que cada
// mañana empiece desde el Día 1 con el panel en 0/5.
//
// Por seguridad SOLO corre contra una base cuyo nombre contenga "ci"
// (ej. .../ahora-ci): nunca contra la base real.
//
// Uso:
//   E2E_EMAIL=ci@ahora.app node backend/scripts/preparar-ci.js

require("dotenv").config();
require("colors");
const mongoose = require("mongoose");

const User = require("../model/userModel");
const Progress = require("../model/ProgressModel");
const Conversation = require("../model/ConversationModel");
const Notification = require("../model/NotificationModel");
const Device = require("../model/DeviceModel");

const EMAIL = (process.env.E2E_EMAIL || "ci@ahora.app").toLowerCase().trim();

async function main() {
  await mongoose.connect(process.env.MONGO_URL);

  const base = mongoose.connection.name || "";
  if (!/ci/i.test(base)) {
    throw new Error(
      `La base "${base}" no parece de pruebas. Este script solo corre contra ` +
        `una base cuyo nombre contenga "ci" (ej. ahora-ci).`
    );
  }

  const user = await User.findOneAndUpdate(
    { email: EMAIL },
    {
      $set: {
        email: EMAIL,
        firstName: "Prueba",
        lastName: "CI",
        locale: "es",
        timezone: "",
        "onboarding.completed": true,
        "onboarding.entregar": ["ansiedad"],
        "onboarding.reminderTime": "06:30",
        // Sin recordatorios: nadie tiene que recibir push de la cuenta de prueba.
        "onboarding.reminderEnabled": false,
        streak: {
          current: 0,
          longest: 0,
          lastActiveDate: null,
          totalPrayers: 0,
          totalTasks: 0,
        },
        push: { lastReminderOn: null, lastReminderAt: null },
      },
      $unset: { loginCode: "" },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const [progreso, conversaciones, avisos, aparatos] = await Promise.all([
    Progress.deleteMany({ user: user._id }),
    Conversation.deleteMany({ user: user._id }),
    Notification.deleteMany({ user: user._id }),
    Device.deleteMany({ user: user._id }),
  ]);

  console.log(
    `\n✅  Base "${base}" lista. Usuario de prueba: ${EMAIL}\n` +
      `    Borrado: ${progreso.deletedCount} días de progreso, ` +
      `${conversaciones.deletedCount} conversaciones, ` +
      `${avisos.deletedCount} avisos, ${aparatos.deletedCount} aparatos.\n`.green
  );
}

main()
  .catch((err) => {
    console.error(`\n❌  ${err.message}\n`.red);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
