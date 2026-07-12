// Prueba el flujo REAL de punta a punta contra tu backend corriendo:
//   1. Pide código de acceso a tu email (login OTP)
//   2. Tú pegas el código en la terminal
//   3. Manda mensajes por TU endpoint  ->  que llama a Claude
//   4. Muestra la respuesta (y mantiene la conversación, para ver la memoria)
//
// Requisitos ANTES de correr esto:
//   - El backend corriendo:  npm run server   (en otra terminal)
//   - ANTHROPIC_API_KEY en el .env             (para que responda Claude)
//   - Mongo conectado
//
// Uso:  node backend/scripts/probar-companero.js
require("dotenv").config();
const readline = require("readline");

const BASE = `http://localhost:${process.env.PORT || 5000}`;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, (a) => res(a.trim())));

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status}: ${data.message || JSON.stringify(data)}`);
  }
  return data;
}

(async () => {
  try {
    console.log(`\nProbando contra ${BASE}`);
    if (!process.env.ANTHROPIC_API_KEY) {
      console.log("⚠️  No hay ANTHROPIC_API_KEY en .env → responderá con frases de reserva, NO Claude.\n");
    }

    // 1) Pedir código de acceso
    const email = await ask("Tu email: ");
    const req = await api("/api/auth/request-code", {
      method: "POST",
      body: { email },
    });
    console.log("→ Código enviado a tu correo.");
    if (req.devCode) console.log(`   (modo dev, el código es: ${req.devCode})`);

    // 2) Verificar el código
    const code = await ask("Pega el código: ");
    const auth = await api("/api/auth/verify-code", {
      method: "POST",
      body: { email, code },
    });
    const token = auth.token;
    console.log(`✓ Logueado como ${auth.firstName || email}\n`);

    // 3) Primer mensaje → crea la conversación (tu endpoint llama a Claude)
    const primer = await ask("Escribe tu primer mensaje: ");
    console.log("… pensando (llamando a Claude) …");
    const convo = await api("/api/conversations", {
      method: "POST",
      token,
      body: { text: primer },
    });
    const convoId = convo._id;
    const ultima = convo.messages[convo.messages.length - 1];
    console.log(`\n🕊️  Compañero: ${ultima.text}\n`);

    // 4) Sigue conversando en la MISMA conversación (para ver la memoria)
    console.log("(Sigue escribiendo para ver si recuerda. Escribe 'salir' para terminar.)\n");
    while (true) {
      const msg = await ask("Tú: ");
      if (!msg || msg.toLowerCase() === "salir") break;
      console.log("… pensando …");
      const r = await api(`/api/conversations/${convoId}/messages`, {
        method: "POST",
        token,
        body: { text: msg },
      });
      console.log(`\n🕊️  Compañero: ${r.reply.text}\n`);
    }

    console.log("Listo. 👋");
  } catch (err) {
    console.error("\n❌ Error:", err.message);
    console.error("   ¿Está el backend corriendo? (npm run server) ¿Mongo conectado?");
  } finally {
    rl.close();
  }
})();
