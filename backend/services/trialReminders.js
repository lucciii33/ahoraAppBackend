const User = require("../model/userModel");
const Device = require("../model/DeviceModel");
const { sendPush } = require("./push");

// "Mañana termina tu prueba gratis": a quien está en la prueba de la tienda y
// NO la ha cancelado, una vez, en las 24 h antes de que se le cobre. Avisar
// antes del primer cobro evita sustos (y reclamos a Apple / Google).
//
// Corre en el mismo barrido que los recordatorios diarios. Idempotente: el
// sello `trialReminderFor` guarda a qué fin de prueba ya se avisó.

const NOMBRES = { basic: "Basic", pro: "Pro" };

async function runTrialTick(ahora = new Date()) {
  const en24h = new Date(ahora.getTime() + 24 * 60 * 60 * 1000);
  const candidatos = await User.find({
    "billing.status": "trial",
    "billing.willRenew": true,
    "billing.expiresAt": { $gt: ahora, $lte: en24h },
  }).select("locale billing");

  let enviados = 0;
  for (const u of candidatos) {
    const fin = u.billing.expiresAt;
    if (u.billing.trialReminderFor?.getTime() === fin.getTime()) continue;

    try {
      const aparatos = await Device.find({ user: u._id, disabledAt: null }).select("token");
      if (aparatos.length) {
        const en = u.locale === "en";
        const plan = NOMBRES[u.billing.plan] || "";
        const { invalidTokens } = await sendPush(
          aparatos.map((d) => d.token),
          {
            title: en ? "Your free trial ends tomorrow" : "Mañana termina tu prueba gratis",
            body: en
              ? `Your AHORA ${plan} subscription will renew automatically. You can cancel anytime from your store settings.`
              : `Tu suscripción a AHORA ${plan} se renovará automáticamente. Puedes cancelar cuando quieras desde los ajustes de la tienda.`,
            data: { type: "trial-ending" },
          }
        );
        if (invalidTokens.length) {
          await Device.updateMany(
            { token: { $in: invalidTokens } },
            { $set: { disabledAt: new Date() } }
          );
        }
        enviados++;
      }
      // Se sella aunque no tenga teléfono: no hay a quién avisar después.
      await User.updateOne({ _id: u._id }, { $set: { "billing.trialReminderFor": fin } });
    } catch (err) {
      console.error(`⚠️  [AHORA] aviso de fin de prueba falló para ${u._id}: ${err.message}`);
    }
  }
  return { revisados: candidatos.length, enviados };
}

module.exports = { runTrialTick };
