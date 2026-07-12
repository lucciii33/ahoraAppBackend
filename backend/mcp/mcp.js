// Servidor MCP montado como ruta HTTP del propio backend (misma app, mismo
// deploy). Expone 3 tools que Claude (o cualquier cliente MCP, como la app
// Olivia) puede llamar por la URL:  POST <backend>/mcp
//
// Transporte "streamable HTTP" en modo stateless: creamos un server + transport
// por cada request (no guardamos sesión), que es lo más simple y robusto para
// un endpoint público.
const crypto = require("node:crypto");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StreamableHTTPServerTransport,
} = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");

const {
  buscarBiblia,
  buscarPsicologia,
  buscarBudismo,
} = require("./corpus");

// Envuelve una lista de resultados en el formato que espera MCP.
function texto(lineas, vacio) {
  const body = lineas.length ? lineas.join("\n\n") : vacio;
  return { content: [{ type: "text", text: body }] };
}

function crearServidor() {
  const server = new McpServer({ name: "recursos-mcp", version: "1.0.0" });

  server.tool(
    "buscar_biblia",
    "Busca versículos de la Biblia por palabra clave o por referencia (ej. 'Juan 3:16', 'paz', 'ansiedad').",
    {
      consulta: z
        .string()
        .min(1, "La consulta no puede estar vacía.")
        .describe("Palabra clave o referencia bíblica"),
    },
    async ({ consulta }) =>
      texto(buscarBiblia(consulta), "No encontré versículos para esa búsqueda.")
  );

  server.tool(
    "buscar_psicologia",
    "Busca recursos de psicología (manejo de emociones, ansiedad, hábitos, sueño, etc.).",
    {
      consulta: z
        .string()
        .min(1, "La consulta no puede estar vacía.")
        .describe("Tema o palabra clave de psicología"),
    },
    async ({ consulta }) =>
      texto(
        buscarPsicologia(consulta),
        "No encontré recursos de psicología para eso."
      )
  );

  server.tool(
    "buscar_budismo",
    "Busca textos y enseñanzas de budismo (mindfulness, desapego, compasión, etc.).",
    {
      consulta: z
        .string()
        .min(1, "La consulta no puede estar vacía.")
        .describe("Tema o palabra clave de budismo"),
    },
    async ({ consulta }) =>
      texto(buscarBudismo(consulta), "No encontré textos de budismo para eso.")
  );

  return server;
}

// Comparación en tiempo constante (evita filtrar el token por timing).
function tokenValido(recibido, esperado) {
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Middleware: protege /mcp con el token de MCP_API_KEY.
// El cliente manda el token en la cabecera "X-API-Key: <token>".
// (También se acepta "Authorization: Bearer <token>" por compatibilidad con
// el MCP connector de Anthropic.)
// Si MCP_API_KEY no está definido, deja pasar (modo local) pero avisa.
function mcpAuth(req, res, next) {
  const esperado = process.env.MCP_API_KEY;
  if (!esperado) {
    console.warn("⚠️  /mcp SIN protección: define MCP_API_KEY en el .env");
    return next();
  }
  const authHeader = req.headers.authorization || "";
  const recibido =
    req.headers["x-api-key"] ||
    (authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "");
  if (!recibido || !tokenValido(recibido, esperado)) {
    return res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "No autorizado." },
      id: null,
    });
  }
  next();
}

// Handler de Express para POST /mcp
async function mcpHandler(req, res) {
  const server = crearServidor();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
  });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP error:", err.message);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Error interno del servidor MCP." },
        id: null,
      });
    }
  }
}

// GET/DELETE no se usan en modo stateless.
function mcpMethodNotAllowed(_req, res) {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Método no permitido." },
    id: null,
  });
}

module.exports = { mcpAuth, mcpHandler, mcpMethodNotAllowed };
