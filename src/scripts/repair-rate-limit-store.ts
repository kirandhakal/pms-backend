import { AppDataSource } from '../config/data-source';
import { RateLimitStore1798200000000 } from '../migrations/1798200000000-RateLimitStore';

async function repair() {
  // Repair only this store on legacy databases without synchronizing unrelated tables.
  AppDataSource.setOptions({ synchronize: false, migrationsRun: false });
  await AppDataSource.initialize();
  const runner = AppDataSource.createQueryRunner();
  try {
    await runner.startTransaction();
    await new RateLimitStore1798200000000().up(runner);
    await runner.commitTransaction();
    console.log('Rate-limit store is ready.');
  } catch (error) {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
    await AppDataSource.destroy();
  }
}
repair().catch(() => { console.error('Rate-limit store repair failed. Check database connectivity and DDL permissions.'); process.exitCode = 1; });
