require("colors");
const cron = require("node-cron");
const { runReminderTick, MARGEN_MIN } = require("./reminders");
const { DRIVER, pushConfigurado } = require("./push");
const { runTrialTick } = require("./trialReminders");

// El reloj del backend: el barrido de los recordatorios diarios y, en el mismo
// pase, el aviso de fin de prueba gratis (services/trialReminders.js).
//
// El barrido corre cada pocos minutos y NO a la hora de nadie en concreto:
// como cada persona tiene su hora y su zona, lo que hace es preguntar en cada
// pase "¿a quién le tocaba y aún no le ha salido?". Por eso puede correr tan
// a menudo como se quiera sin mandar nada de más — el sello `lastReminderOn`
// de cada usuario es lo que garantiza un solo aviso al día.
//
// REMINDER_CRON  patrón cron; por defecto cada 5 minutos.
// REMINDERS_ENABLED=false  lo apaga (útil en local, o en réplicas del servidor
//                          que no deben mandar nada).
const PATRON = process.env.REMINDER_CRON || "*/5 * * * *";
const ACTIVO = process.env.REMINDERS_ENABLED !== "false";

let tarea = null;

function startScheduler() {
  if (!ACTIVO) {
    console.log("⏰  [AHORA] recordatorios desactivados (REMINDERS_ENABLED=false)".gray);
    return null;
  }
  if (tarea) return tarea;

  if (!cron.validate(PATRON)) {
    console.error(`⚠️  [AHORA] REMINDER_CRON inválido ("${PATRON}"), sin recordatorios`.red);
    return null;
  }

  tarea = cron.schedule(
    PATRON,
    async () => {
      try {
        const { revisados, enviados } = await runReminderTick();
        // Solo hablamos cuando hay algo que contar: si no, el log del servidor
        // se llenaría de líneas vacías cada cinco minutos.
        if (enviados) {
          console.log(
            `⏰  [AHORA] recordatorios: ${enviados} enviado(s) de ${revisados} revisado(s)`.green
          );
        }
      } catch (err) {
        console.error(`⚠️  [AHORA] barrido de recordatorios falló: ${err.message}`.red);
      }
      // Mismo reloj: "mañana termina tu prueba gratis".
      try {
        const { enviados } = await runTrialTick();
        if (enviados) console.log(`⏰  [AHORA] fin de prueba: ${enviados} aviso(s)`.green);
      } catch (err) {
        console.error(`⚠️  [AHORA] barrido de fin de prueba falló: ${err.message}`.red);
      }
    },
    // `noOverlap` evita que un barrido lento se pise con el siguiente.
    { name: "ahora-recordatorios", noOverlap: true }
  );

  const como =
    DRIVER === "fcm"
      ? pushConfigurado()
        ? "FCM"
        : "FCM sin credenciales — no saldrá nada"
      : "stub (solo consola)";
  console.log(
    `⏰  [AHORA] recordatorios activos · ${PATRON} · margen ${MARGEN_MIN} min · ${como}`.cyan
  );
  return tarea;
}

function stopScheduler() {
  if (tarea) {
    tarea.stop();
    tarea = null;
  }
}

module.exports = { startScheduler, stopScheduler };
