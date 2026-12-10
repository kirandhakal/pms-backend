import express from 'express';
import { z } from 'zod';
import catalog from './routes.json';
import { planSchema } from '../services/ProjectPlanning';
import { workloadSchema } from '../services/WorkloadService';
import { definitionSchema } from '../services/PerformanceService';
import { registerSchema, loginSchema, updateProfileSchema, changePasswordSchema } from '../validations/auth.schemas';

export const specification: any = catalog;
const schemas: Record<string, z.ZodType> = {
 'post /auth/register': registerSchema, 'post /auth/login': loginSchema,
 'patch /auth/profile': updateProfileSchema, 'patch /auth/change-password': changePasswordSchema,
};
for (const [key, schema] of Object.entries(schemas)) {
 const [method, path] = key.split(' ');
 specification.paths[path][method].requestBody = {required:true,content:{'application/json':{schema:z.toJSONSchema(schema,{unrepresentable:'any'})}}};
}
// Public auth handlers are mounted after routers with authentication middleware in routes/index.ts.
// Keep the documented security conservative until that routing behavior is changed.
specification.components.schemas = {
 ProjectPlan: z.toJSONSchema(planSchema,{unrepresentable:'any'}),
 TaskWorkload: z.toJSONSchema(workloadSchema,{unrepresentable:'any'}),
 KpiDefinition: z.toJSONSchema(definitionSchema,{unrepresentable:'any'}),
};
for (const path of ['/projects/capacity','/projects/{id}/workload','/projects/{id}/reports']) {
 for (const name of ['from','to']) specification.paths[path].get.parameters.push({name,in:'query',required:true,schema:{type:'string',format:'date'},description:'Inclusive reporting date (YYYY-MM-DD).'});
}
specification.paths['/projects/documents/{documentId}/content'].put.requestBody = {required:true,content:{'application/octet-stream':{schema:{type:'string',format:'binary'}}}};
export const docsRouter = express.Router();
docsRouter.get('/openapi.json', (_req,res) => res.json(specification));
docsRouter.get('/swagger-init.js', (_req,res) => res.type('application/javascript').send('window.onload=()=>window.ui=SwaggerUIBundle({url:"./openapi.json",dom_id:"#swagger-ui",filter:true,persistAuthorization:false,validatorUrl:null});'));
docsRouter.get('/', (_req,res) => res.type('html').send('<!doctype html><html><head><meta charset="utf-8"><title>WorkMitra API</title><link rel="stylesheet" href="./swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="./swagger-ui-bundle.js"></script><script src="./swagger-init.js"></script></body></html>'));
docsRouter.use(express.static(require('swagger-ui-dist').getAbsoluteFSPath(), {index:false}));
