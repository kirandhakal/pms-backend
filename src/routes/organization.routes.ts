import onboarding from "./onboarding.routes";
import { organizationAccess } from "../services/ProjectAccess";
import { ApiError } from "../middlewares/errorHandler";
import { z } from "zod";
import { Router } from "express";
import { authenticate } from "../middlewares/auth";
import { OrganizationController } from "../controllers/OrganizationController";

const router = Router();
const organizationController = new OrganizationController();

router.use(authenticate);

router.use(onboarding);
router.get("/search", organizationController.search);
router.post("/join", organizationController.join);
router.get("/invites/:token/preview", organizationController.invitePreview);

router.use("/:teamId", async (req, res, next) => {
    const org = z.uuid().safeParse(req.params.teamId);
    if (!org.success) return res.status(400).json({ message: "Invalid organization." });
    const selected = req.get("X-Organization-Id");
    if (selected && selected !== org.data) throw new ApiError("Organization not found", 404);
    await organizationAccess(req.user!.id, org.data);
    next();
});

router.get("/:teamId/members", organizationController.members);
router.get("/:teamId/users/search", organizationController.searchUsers);
router.post("/:teamId/invite", organizationController.invite);
router.post("/:teamId/invite-link", organizationController.createInviteLink);
router.post("/:teamId/members", organizationController.addMember);
router.post("/:teamId/members/add-user", organizationController.addExistingUser);
router.patch("/:teamId/members/:memberId/role", organizationController.updateMemberRole);
router.get("/:teamId/members/:memberId/permissions", organizationController.getMemberPermissions);
router.put("/:teamId/members/:memberId/permissions", organizationController.setMemberPermissions);
router.delete("/:teamId/members/:memberId", organizationController.removeMember);
router.get("/:teamId/activity", organizationController.activity);

export default router;
