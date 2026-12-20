const express = require("express");
const path = require("path");
const colors = require("colors");
require("dotenv").config();
const cors = require("cors");
const helmet = require("helmet");

const connectDB = require("./config/db");
const { errorHandler } = require("./middleware/errorMiddleware");
const { apiLimiter } = require("./middleware/rateLimiters");
const { protect } = require("./middleware/authMiddleware");
// Sin plan y sin días gratis, el contenido responde 402 (ver services/access).
const { requireAccess } = require("./services/access");

const port = process.env.PORT || 5000;

connectDB();

const app = express();

app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cors());

app.get("/", (req, res) => res.status(200).send("AHORA API ok"));

// Servidor MCP (3 tools: Biblia, psicología, budismo). Fuera de /api para que
// no le aplique el rate limiter de la API. URL pública: <backend>/mcp
const { mcpAuth, mcpHandler, mcpMethodNotAllowed } = require("./mcp/mcp");
app.post("/mcp", mcpAuth, mcpHandler);
app.get("/mcp", mcpMethodNotAllowed);
app.delete("/mcp", mcpMethodNotAllowed);

// Webhook de RevenueCat (compras de App Store / Google Play). Fuera del rate
// limiter: RevenueCat reintenta y no debe chocar con el límite por IP.
app.post(
  "/api/billing/webhook",
  require("./controllers/billingController").webhook
);

app.use("/api", apiLimiter);
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/devotionals", protect, requireAccess, require("./routes/devotionalRoutes"));
app.use("/api/daily", protect, requireAccess, require("./routes/dailyRoutes"));
app.use("/api/conversations", protect, requireAccess, require("./routes/conversationRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/devices", require("./routes/deviceRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/billing", require("./routes/billingRoutes"));

// Textos legales públicos (la App Store pide sus URLs).
const legal = (file) => (req, res) =>
  res.sendFile(path.join(__dirname, "public", "legal", file));
app.get(["/privacidad", "/privacy"], legal("privacidad.html"));
app.get(["/terminos", "/terms"], legal("terminos.html"));

app.use((req, res) => res.status(404).json({ message: "Route not found" }));
app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  app.listen(port, "0.0.0.0", () =>
    console.log(`AHORA server started on port ${port}`.green)
  );
  // Barrido de los recordatorios diarios (push a la hora que cada persona
  // eligió en el onboarding). Solo con el servidor arriba: en las pruebas no
  // queremos un cron corriendo por detrás.
  require("./services/scheduler").startScheduler();
}

module.exports = app;
