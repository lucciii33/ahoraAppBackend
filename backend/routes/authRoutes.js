const express = require("express");
const router = express.Router();
const {
  requestCode,
  verifyCode,
  getMe,
  updateMe,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { authLimiter, otpVerifyLimiter } = require("../middleware/rateLimiters");

router.post("/request-code", authLimiter, requestCode);
router.post("/verify-code", otpVerifyLimiter, verifyCode);
router.get("/me", protect, getMe);
router.put("/me", protect, updateMe);

module.exports = router;
