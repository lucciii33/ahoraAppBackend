const express = require("express");
const colors = require("colors");
require("dotenv").config();
const cors = require("cors");
const helmet = require("helmet");

const connectDB = require("./config/db");
const { errorHandler } = require("./middleware/errorMiddleware");
const { apiLimiter } = require("./middleware/rateLimiters");

const port = process.env.PORT || 5000;

connectDB();

const app = express();

app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cors());

app.get("/", (req, res) => res.status(200).send("AHORA API ok"));

app.use("/api", apiLimiter);
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/devotionals", require("./routes/devotionalRoutes"));
app.use("/api/daily", require("./routes/dailyRoutes"));
app.use("/api/conversations", require("./routes/conversationRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));

app.use((req, res) => res.status(404).json({ message: "Route not found" }));
app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  app.listen(port, "0.0.0.0", () =>
    console.log(`AHORA server started on port ${port}`.green)
  );
}

module.exports = app;
