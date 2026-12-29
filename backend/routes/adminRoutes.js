const express = require("express");
const router = express.Router();
const {
  requestAdminCode,
  verifyAdminCode,
  adminMe,
  listDays,
  getDay,
  updateDay,
  createDay,
  deleteDay,
  translate,
} = require("../controllers/adminController");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { authLimiter, otpVerifyLimiter } = require("../middleware/rateLimiters");

// Login del panel (público, con los mismos límites que el de la app).
router.post("/auth/request-code", authLimiter, requestAdminCode);
router.post("/auth/verify-code", otpVerifyLimiter, verifyAdminCode);

// Todo lo demás, solo para admins.
router.use(protect, adminOnly);
router.get("/me", adminMe);
router.get("/days", listDays);
router.post("/days", createDay);
router.get("/days/:n", getDay);
router.put("/days/:n", updateDay);
router.delete("/days/:n", deleteDay);
router.post("/translate", translate);

module.exports = router;
