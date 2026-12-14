import {AppDataSource} from '../config/data-source';
import {runReportSchedules} from '../services/ReportArchiveService';
(async()=>{await AppDataSource.initialize();try{await runReportSchedules();}finally{await AppDataSource.destroy();}})().catch(e=>{console.error(e);process.exitCode=1;});
