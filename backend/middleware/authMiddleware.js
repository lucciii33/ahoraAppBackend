const jwt = require("jsonwebtoken");
const asyncHandler = require("express-async-handler");
const User = require("../model/userModel");

const protect = asyncHandler(async (req, res, next) => {
  // Ya autenticado más arriba (p. ej. `protect` a nivel de router + en la
  // ruta): no volver a leer el usuario de la base.
  if (req.user) return next();
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {
      token = req.headers.authorization.split(" ")[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET_NODE);
      req.user = await User.findById(decoded.id).select("-loginCode");

      if (!req.user) {
        res.status(401);
        throw new Error("No autorizado");
      }
      return next();
    } catch (error) {
      res.status(401);
      throw new Error(error?.message || "No autorizado");
    }
  }

  if (!token) {
    res.status(401);
    throw new Error("No autorizado, falta el token");
  }
});

// Va siempre después de `protect`. Como `protect` lee al usuario de la base en
// cada petición, quitarle el rol corta el acceso al instante aunque su token
// siga vigente.
const adminOnly = (req, res, next) => {
  if (req.user?.role !== "admin") {
    res.status(403);
    return next(new Error("Solo para administradores."));
  }
  next();
};

module.exports = { protect, adminOnly };
