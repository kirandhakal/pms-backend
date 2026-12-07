import recoveryRouter from './password-recovery.routes';
import { rateLimit } from '../middlewares/rateLimit';
import { Router } from "express";
import { AuthController } from "../controllers/AuthController";
import { authenticate } from "../middlewares/auth";

const router = Router();
const authController = new AuthController();

router.use(recoveryRouter);
router.post("/register", rateLimit("register", 5, 900), authController.register);
router.post("/login", rateLimit("login-ip", 30, 900), rateLimit("login-email", 10, 900, true), authController.login);
router.post("/logout", authenticate, authController.logout);
router.get("/me", authenticate, authController.getCurrentUser);
router.patch("/profile", authenticate, authController.updateProfile);
router.patch("/change-password", authenticate, rateLimit("change-password", 10, 900), authController.changePassword);
router.post("/setup-super-admin", authController.setupSuperAdmin);

export default router;