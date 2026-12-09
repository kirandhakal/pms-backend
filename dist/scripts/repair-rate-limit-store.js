"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const data_source_1 = require("../config/data-source");
const _1798200000000_RateLimitStore_1 = require("../migrations/1798200000000-RateLimitStore");
async function repair() {
    // Repair only this store on legacy databases without synchronizing unrelated tables.
    data_source_1.AppDataSource.setOptions({ synchronize: false, migrationsRun: false });
    await data_source_1.AppDataSource.initialize();
    const runner = data_source_1.AppDataSource.createQueryRunner();
    try {
        await runner.startTransaction();
        await new _1798200000000_RateLimitStore_1.RateLimitStore1798200000000().up(runner);
        await runner.commitTransaction();
        console.log('Rate-limit store is ready.');
    }
    catch (error) {
        if (runner.isTransactionActive)
            await runner.rollbackTransaction();
        throw error;
    }
    finally {
        await runner.release();
        await data_source_1.AppDataSource.destroy();
    }
}
repair().catch(() => { console.error('Rate-limit store repair failed. Check database connectivity and DDL permissions.'); process.exitCode = 1; });
