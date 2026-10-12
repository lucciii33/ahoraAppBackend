// Envío de email del código OTP.
//   MAIL_DRIVER=stub    -> no envía nada; loguea el código por consola.
//   MAIL_DRIVER=brevo   -> envía de verdad con la API de Brevo (BREVO_API_KEY).
//   MAIL_DRIVER=mailjet -> envía de verdad con node-mailjet.
// El controlador decide, además, si devuelve el código en la respuesta
// (solo fuera de producción y con driver stub) para facilitar las pruebas.

const DRIVER = process.env.MAIL_DRIVER || "stub";
const FROM_EMAIL = process.env.MAIL_FROM_EMAIL || "hola@ahora.app";
const FROM_NAME = process.env.MAIL_FROM_NAME || "AHORA";

let _mailjet = null;
function getMailjet() {
  if (!_mailjet) {
    const Mailjet = require("node-mailjet");
    _mailjet = Mailjet.apiConnect(
      process.env.MJ_APIKEY_PUBLIC,
      process.env.MJ_APIKEY_PRIVATE
    );
  }
  return _mailjet;
}

async function sendLoginCode(email, code, locale = "es") {
  const t =
    locale === "en"
      ? {
          subject: "Your AHORA access code",
          line: `Your code is ${code}. It expires in 10 minutes.`,
        }
      : {
          subject: "Tu código de acceso a AHORA",
          line: `Tu código es ${code}. Caduca en 10 minutos.`,
        };

  // Siempre imprimimos el código en la consola del backend, sin importar el
  // driver. Así el login se puede probar aunque el email no llegue.
  console.log(
    `\n📧  [AHORA] Código de acceso para ${email}: ${code}  (driver=${DRIVER})\n`
      .yellow
  );

  if (DRIVER === "stub") {
    return { driver: "stub" };
  }

  const html = `<div style="font-family:sans-serif;padding:24px;text-align:center;color:#33302B">
            <h2 style="color:#5570C4;letter-spacing:.16em">AHORA</h2>
            <p style="font-size:16px">${t.line}</p>
            <div style="font-size:34px;font-weight:700;letter-spacing:.3em;margin:16px 0;color:#33302B">${code}</div>
          </div>`;

  if (DRIVER === "brevo") {
    // API transaccional de Brevo: https://developers.brevo.com/reference/sendtransacemail
    // El remitente (MAIL_FROM_EMAIL) tiene que estar verificado en Brevo.
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { email: FROM_EMAIL, name: FROM_NAME },
        to: [{ email }],
        subject: t.subject,
        textContent: t.line,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      throw new Error(`Brevo respondió ${res.status}: ${await res.text()}`);
    }
    return { driver: "brevo" };
  }

  await getMailjet()
    .post("send", { version: "v3.1" })
    .request({
      Messages: [
        {
          From: { Email: FROM_EMAIL, Name: FROM_NAME },
          To: [{ Email: email }],
          Subject: t.subject,
          TextPart: t.line,
          HTMLPart: html,
        },
      ],
    });
  return { driver: "mailjet" };
}

module.exports = { sendLoginCode, DRIVER };
