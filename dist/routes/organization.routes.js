"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const onboarding_routes_1 = __importDefault(require("./onboarding.routes"));
const ProjectAccess_1 = require("../services/ProjectAccess");
const errorHandler_1 = require("../middlewares/errorHandler");
const zod_1 = require("zod");
const express_1 = require("express");
const auth_1 = require("../middlewares/auth");
const OrganizationController_1 = require("../controllers/OrganizationController");
const router = (0, express_1.Router)();
const organizationController = new OrganizationController_1.OrganizationController();
router.use(auth_1.authenticate);
router.use(onboarding_routes_1.default);
router.get("/search", organizationController.search);
router.post("/join", organizationController.join);
router.get("/invites/:token/preview", organizationController.invitePreview);
router.use("/:teamId", async (req, res, next) => {
    const org = zod_1.z.uuid().safeParse(req.params.teamId);
    if (!org.success)
        return res.status(400).json({ message: "Invalid organization." });
    const selected = req.get("X-Organization-Id");
    if (selected && selected !== org.data)
        throw new errorHandler_1.ApiError("Organization not found", 404);
    await (0, ProjectAccess_1.organizationAccess)(req.user.id, org.data);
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
exports.default = router;
