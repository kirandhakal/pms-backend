"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.docsRouter = exports.specification = void 0;
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const routes_json_1 = __importDefault(require("./routes.json"));
const ProjectPlanning_1 = require("../services/ProjectPlanning");
const WorkloadService_1 = require("../services/WorkloadService");
const PerformanceService_1 = require("../services/PerformanceService");
const auth_schemas_1 = require("../validations/auth.schemas");
exports.specification = routes_json_1.default;
const schemas = {
    'post /auth/register': auth_schemas_1.registerSchema, 'post /auth/login': auth_schemas_1.loginSchema,
    'patch /auth/profile': auth_schemas_1.updateProfileSchema, 'patch /auth/change-password': auth_schemas_1.changePasswordSchema,
};
for (const [key, schema] of Object.entries(schemas)) {
    const [method, path] = key.split(' ');
    exports.specification.paths[path][method].requestBody = { required: true, content: { 'application/json': { schema: zod_1.z.toJSONSchema(schema, { unrepresentable: 'any' }) } } };
}
// Public auth handlers are mounted after routers with authentication middleware in routes/index.ts.
// Keep the documented security conservative until that routing behavior is changed.
exports.specification.components.schemas = {
    ProjectPlan: zod_1.z.toJSONSchema(ProjectPlanning_1.planSchema, { unrepresentable: 'any' }),
    TaskWorkload: zod_1.z.toJSONSchema(WorkloadService_1.workloadSchema, { unrepresentable: 'any' }),
    KpiDefinition: zod_1.z.toJSONSchema(PerformanceService_1.definitionSchema, { unrepresentable: 'any' }),
};
for (const path of ['/projects/capacity', '/projects/{id}/workload', '/projects/{id}/reports']) {
    for (const name of ['from', 'to'])
        exports.specification.paths[path].get.parameters.push({ name, in: 'query', required: true, schema: { type: 'string', format: 'date' }, description: 'Inclusive reporting date (YYYY-MM-DD).' });
}
exports.specification.paths['/projects/documents/{documentId}/content'].put.requestBody = { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } };
exports.docsRouter = express_1.default.Router();
exports.docsRouter.get('/openapi.json', (_req, res) => res.json(exports.specification));
exports.docsRouter.get('/swagger-init.js', (_req, res) => res.type('application/javascript').send('window.onload=()=>window.ui=SwaggerUIBundle({url:"./openapi.json",dom_id:"#swagger-ui",filter:true,persistAuthorization:false,validatorUrl:null});'));
exports.docsRouter.get('/', (_req, res) => res.type('html').send('<!doctype html><html><head><meta charset="utf-8"><title>WorkMitra API</title><link rel="stylesheet" href="./swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="./swagger-ui-bundle.js"></script><script src="./swagger-init.js"></script></body></html>'));
exports.docsRouter.use(express_1.default.static(require('swagger-ui-dist').getAbsoluteFSPath(), { index: false }));
