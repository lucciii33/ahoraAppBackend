// Envío de notificaciones al teléfono, vía Firebase Cloud Messaging.
//
//   PUSH_DRIVER=stub -> no envía nada; escribe por consola lo que habría ido.
//   PUSH_DRIVER=fcm  -> envía de verdad con firebase-admin.
//
// FCM cubre las dos plataformas: a Android entrega directo, y a iOS a través
// de APNs. El backend NO habla con Apple: hay que subir la llave APNs (.p8)
// al proyecto de Firebase una vez, y desde entonces un solo `send` sirve para
// los dos. Ver README (sección "Notificaciones push").
//
// Credenciales, por orden de preferencia:
//   FIREBASE_SERVICE_ACCOUNT_BASE64  -> el JSON de la cuenta de servicio en
//                                       base64 (lo cómodo en Render/Heroku,
//                                       donde una variable multilínea molesta).
//   FIREBASE_SERVICE_ACCOUNT         -> el mismo JSON, en crudo.
//   GOOGLE_APPLICATION_CREDENTIALS   -> ruta a un fichero (lo estándar de
//                                       Google; lo recoge el SDK solo).

require("colors"); // este servicio también corre desde scripts sueltos

const DRIVER = process.env.PUSH_DRIVER || "stub";

// FCM acepta como mucho 500 tokens por envío.
const MAX_POR_LOTE = 500;

// Códigos con los que FCM dice "este token ya no sirve" (app desinstalada,
// token rotado). Son los únicos ante los que damos el aparato de baja: un
// error de red no debe borrar el teléfono de nadie.
const TOKENS_MUERTOS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

let _app = null;
let _initError = null;

function credencial(admin) {
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (b64) {
    return admin.credential.cert(
      JSON.parse(Buffer.from(b64, "base64").toString("utf8"))
    );
  }
  const crudo = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (crudo) return admin.credential.cert(JSON.parse(crudo));
  // Sin variable propia: que el SDK busque GOOGLE_APPLICATION_CREDENTIALS.
  return admin.credential.applicationDefault();
}

// La app de firebase-admin, creada una sola vez y solo si de verdad se va a
// enviar. Si las credenciales están mal, guardamos el error y seguimos como
// stub: un recordatorio que no sale no debe tumbar el servidor.
function getApp() {
  if (_app || _initError) return _app;
  try {
    const admin = require("firebase-admin");
    _app = admin.apps.length
      ? admin.app()
      : admin.initializeApp({ credential: credencial(admin) });
  } catch (err) {
    _initError = err;
    console.error(`⚠️  [AHORA] No se pudo iniciar Firebase: ${err.message}`.red);
  }
  return _app;
}

// ¿Están puestas las credenciales? Lo usa el arranque para avisar en consola.
function pushConfigurado() {
  if (DRIVER !== "fcm") return false;
  return Boolean(getApp());
}

function trocear(lista, tamano) {
  const trozos = [];
  for (let i = 0; i < lista.length; i += tamano) {
    trozos.push(lista.slice(i, i + tamano));
  }
  return trozos;
}

// Envía a una lista de tokens.
//
// Devuelve { sent, failed, invalidTokens }. `invalidTokens` es lo que el
// llamador debe dar de baja: tokens que FCM ya no reconoce.
async function sendPush(tokens, { title, body, data = {} } = {}) {
  const destinos = [...new Set((tokens || []).filter(Boolean))];
  if (!destinos.length) return { sent: 0, failed: 0, invalidTokens: [] };

  // El payload de datos de FCM solo admite cadenas.
  const datos = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, String(v)])
  );

  if (DRIVER === "stub" || !getApp()) {
    console.log(
      `\n🔔  [AHORA] push (driver=${DRIVER}) a ${destinos.length} aparato(s): ` +
        `"${title}" — ${body}\n`.cyan
    );
    return { sent: destinos.length, failed: 0, invalidTokens: [], stub: true };
  }

  const admin = require("firebase-admin");
  let sent = 0;
  let failed = 0;
  const invalidTokens = [];

  for (const lote of trocear(destinos, MAX_POR_LOTE)) {
    const res = await admin.messaging().sendEachForMulticast({
      tokens: lote,
      notification: { title, body },
      data: datos,
      android: {
        priority: "high",
        notification: {
          // Tiene que existir en la app; la creamos en el arranque del cliente.
          channelId: "ahora-recordatorios",
          sound: "default",
          // Un recordatorio nuevo reemplaza al anterior en vez de apilarse.
          tag: datos.type || "ahora",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            // Sin esto iOS no muestra nada con la app en primer plano ni
            // actualiza la burbuja del icono.
            badge: 1,
            "content-available": 1,
          },
        },
      },
    });

    sent += res.successCount;
    failed += res.failureCount;
    res.responses.forEach((r, i) => {
      if (r.success) return;
      const code = r.error?.code;
      if (TOKENS_MUERTOS.has(code)) invalidTokens.push(lote[i]);
      else console.error(`⚠️  [AHORA] push falló (${code}): ${r.error?.message}`);
    });
  }

  return { sent, failed, invalidTokens };
}

module.exports = { sendPush, pushConfigurado, DRIVER };
