"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const data_source_1 = require("../config/data-source");
const ReportArchiveService_1 = require("../services/ReportArchiveService");
(async () => { await data_source_1.AppDataSource.initialize(); try {
    await (0, ReportArchiveService_1.runReportSchedules)();
}
finally {
    await data_source_1.AppDataSource.destroy();
} })().catch(e => { console.error(e); process.exitCode = 1; });
