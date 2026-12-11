"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const EmploymentService_1 = require("./services/EmploymentService");
const router_1 = require("./docs/router");
const ReportArchiveService_1 = require("./services/ReportArchiveService");
const rateLimit_1 = require("./middlewares/rateLimit");
require("reflect-metadata");
const http_1 = require("http");
const chat_1 = require("./realtime/chat");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
const dotenv_1 = __importDefault(require("dotenv"));
const data_source_1 = require("./config/data-source");
const routes_1 = __importDefault(require("./routes"));
const errorHandler_1 = require("./middlewares/errorHandler");
dotenv_1.default.config();
const app = (0, express_1.default)();
const PORT = process.env.PORT || 5000;
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)());
app.use((0, morgan_1.default)("dev"));
app.use(express_1.default.json());
app.get("/health/ready", async (_req, res) => {
    try {
        await data_source_1.AppDataSource.query("SELECT 1");
        res.status(200).json({ status: "ready" });
    }
    catch {
        res.status(503).json({ status: "unavailable" });
    }
});
app.get(/^\/api\/docs$/, (_req, res) => res.redirect(308, "/api/docs/"));
app.use("/api/docs/", router_1.docsRouter);
app.use("/api", (0, rateLimit_1.rateLimit)("api-ip", 300, 60), routes_1.default);
app.use(errorHandler_1.notFoundHandler);
app.use(errorHandler_1.errorHandler);
data_source_1.AppDataSource.initialize()
    .then(() => {
    console.log("Data Source has been initialized!");
    let generatingReports = false;
    const reports = setInterval(async () => {
        if (generatingReports)
            return;
        generatingReports = true;
        try {
            await Promise.allSettled([(0, ReportArchiveService_1.runReportSchedules)(), (0, EmploymentService_1.applyScheduledEmployment)()]).then(results => {
                for (const result of results)
                    if (result.status === "rejected")
                        console.error("Scheduled job failed", result.reason);
            });
        }
        catch (error) {
            console.error('Scheduled report generation failed', error);
        }
        finally {
            generatingReports = false;
        }
    }, 60000);
    reports.unref();
    const server = (0, http_1.createServer)(app);
    (0, chat_1.attachChat)(server);
    server.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
})
    .catch((err) => {
    console.error("Error during Data Source initialization", err);
    process.exitCode = 1;
});
