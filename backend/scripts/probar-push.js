// Manda una notificación push a los teléfonos de una persona, AHORA MISMO,
// sin esperar a la hora de su recordatorio.
//
// Es la forma de comprobar la cadena entera (credenciales de Firebase, token
// del aparato, permisos del teléfono) en un segundo en vez de esperar a las
// 6:30 de la mañana.
//
// Requisitos:
//   - PUSH_DRIVER=fcm y las credenciales en el .env (si está en "stub" solo
//     lo escribe por consola, que también sirve para ver que la lógica corre)
//   - La persona tiene que haber abierto la app, iniciado sesión y aceptado
//     el permiso de notificaciones al menos una vez. Eso es lo que registra
//     el teléfono; sin aparato registrado no hay a dónde mandar.
//
// Uso:
//   node backend/scripts/probar-push.js tu@email.com
//   node backend/scripts/probar-push.js tu@email.com "Título" "Cuerpo"
//   node backend/scripts/probar-push.js --recordatorio tu@email.com
//        ^ manda el recordatorio REAL del día (el mismo texto que saldría a
//          su hora), y además lo deja en la bandeja de la app.

require("dotenv").config();
require("colors");
const mongoose = require("mongoose");

const User = require("../model/userModel");
const Device = require("../model/DeviceModel");
const { sendPush, DRIVER } = require("../services/push");
const { enviarRecordatorio, horaLocal, TZ_RESERVA } = require("../services/reminders");

async function main() {
  const args = process.argv.slice(2);
  const comoRecordatorio = args.includes("--recordatorio");
  const [email, titulo, cuerpo] = args.filter((a) => a !== "--recordatorio");

  if (!email) {
    console.log(
      "\nUso:  node backend/scripts/probar-push.js <email> [título] [cuerpo]\n" +
        "      node backend/scripts/probar-push.js --recordatorio <email>\n"
    );
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URL);

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    console.log(`\n❌  No hay ningún usuario con el correo ${email}.\n`.red);
    return;
  }

  const aparatos = await Device.find({ user: user._id, disabledAt: null });

  console.log(`\n👤  ${user.firstName} <${user.email}>`);
  console.log(`    driver de push : ${DRIVER}${DRIVER === "stub" ? "  (solo consola)".yellow : ""}`);
  console.log(`    hora elegida   : ${user.onboarding?.reminderTime || "—"}`);
  console.log(`    recordatorio   : ${user.onboarding?.reminderEnabled === false ? "APAGADO".yellow : "encendido"}`);

  const tz = user.timezone || `${TZ_RESERVA} (de reserva)`;
  const { ymd, minutos } = horaLocal(new Date(), user.timezone || TZ_RESERVA);
  const hh = `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
  console.log(`    zona horaria   : ${tz}`);
  console.log(`    su hora ahora  : ${ymd} ${hh}`);
  console.log(`    aparatos       : ${aparatos.length}`);
  aparatos.forEach((d) =>
    console.log(`      · ${d.platform}  ${d.token.slice(0, 18)}…  (visto ${d.lastSeenAt.toISOString().slice(0, 16).replace("T", " ")})`)
  );

  if (!aparatos.length) {
    console.log(
      "\n⚠️   Esta persona no tiene ningún teléfono registrado.\n".yellow +
        "    Abre la app, inicia sesión y acepta el permiso de notificaciones.\n" +
        "    El registro ocurre solo, en cuanto hay sesión y permiso.\n"
    );
    return;
  }

  if (comoRecordatorio) {
    // El recordatorio de verdad: mismo texto, mismo sello, misma entrada en la
    // bandeja. Se le quita el sello antes para que no lo dé por ya enviado.
    await User.updateOne({ _id: user._id }, { $set: { "push.lastReminderOn": null } });
    const r = await enviarRecordatorio(user, ymd);
    console.log(`\n📨  Recordatorio del día enviado:`, r, "\n");
    return;
  }

  const en = user.locale === "en";
  const r = await sendPush(
    aparatos.map((d) => d.token),
    {
      title: titulo || (en ? "AHORA — test" : "AHORA — prueba"),
      body: cuerpo || (en ? "Push is working." : "El push funciona. Nos vemos a tu hora."),
      data: { type: "test" },
    }
  );

  if (r.invalidTokens?.length) {
    await Device.updateMany(
      { token: { $in: r.invalidTokens } },
      { $set: { disabledAt: new Date() } }
    );
    console.log(`    (${r.invalidTokens.length} token[s] muerto[s] dados de baja)`.gray);
  }

  console.log(`\n📨  Enviados ${r.sent}, fallidos ${r.failed}.`);
  console.log(
    r.stub
      ? "    Driver en stub: no salió al teléfono. Pon PUSH_DRIVER=fcm para enviar de verdad.\n".yellow
      : "    Mira el teléfono. 📱\n".green
  );
}

main()
  .catch((e) => console.error(`\n❌  ${e.message}\n`.red))
  .finally(() => mongoose.disconnect());
