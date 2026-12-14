const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../src');
const paths = {};
function visit(file, prefix, routerName = 'router') {
 const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
 const imports = new Map();
 for (const statement of source.statements) {
  if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
  const target = statement.moduleSpecifier.text;
  if (!target.startsWith('.')) continue;
  const resolved = path.resolve(path.dirname(file), target + '.ts');
  if (statement.importClause.name) imports.set(statement.importClause.name.text, [resolved, 'router']);
  const bindings = statement.importClause.namedBindings;
  if (bindings && ts.isNamedImports(bindings)) for (const item of bindings.elements) imports.set(item.name.text, [resolved, (item.propertyName || item.name).text]);
 }
 function scan(node) {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === routerName) {
   const method = node.expression.name.text;
   const args = [...node.arguments];
   const suffix = args[0] && ts.isStringLiteral(args[0]) ? args.shift().text : '';
   if (method === 'use') {
    for (const arg of args) if (ts.isIdentifier(arg) && imports.has(arg.text)) {
     const [child, name] = imports.get(arg.text);
     if (/routes|realtime/.test(child) && fs.existsSync(child)) visit(child, prefix + suffix, name);
    }
   } else if (['get','post','put','patch','delete'].includes(method)) {
    const url = (prefix + suffix).replace(/\/$/, '').replace(/:([\w]+)/g, '{$1}');
    const parameters = [...url.matchAll(/\{(\w+)\}/g)].map(match => ({name:match[1],in:'path',required:true,schema:{type:'string'}}));
    const publicRoute = url === '/contact' && method === 'post';
    if (!publicRoute) parameters.push({name:'X-Organization-Id',in:'header',required:url.startsWith('/projects'),description:'Selected organization UUID. Membership and resource permissions are checked by the server.',schema:{type:'string',format:'uuid'}});
    const operation = {tags:[url.split('/')[1]],summary:method.toUpperCase()+' '+url,operationId:method+'_'+url.replace(/[^\w]/g,'_'),description:'Route: '+path.relative(root,file)+'. Responses follow the existing endpoint contract. Authentication and resource permissions are enforced by the server.',security:publicRoute?[]:[{bearerAuth:[]}],parameters,responses:{'2XX':{description:'Successful operation; response shape is endpoint-specific.'},'400':{description:'Invalid input or workspace'},'401':{description:'Missing or invalid session'},'403':{description:'Insufficient permission'},'404':{description:'Resource not found'},'409':{description:'Conflict or stale version'},'429':{description:'Rate limit exceeded'}}};
    if (['post','put','patch'].includes(method)) operation.requestBody={description:'Endpoint-specific JSON payload; see server validation for fields not yet modeled.',content:{'application/json':{schema:{type:'object',additionalProperties:true}}}};
    (paths[url] ||= {})[method] = operation;
   }
  }
  ts.forEachChild(node, scan);
 }
 scan(source);
}
visit(path.join(root,'routes/index.ts'),'');
const spec={openapi:'3.1.0',info:{title:'WorkMitra API',version:'1.0.0',description:'REST route reference. Use a session token from login with Authorize and supply X-Organization-Id for organization work. Generic schemas indicate contracts not yet fully modeled. Socket.IO events are outside this REST specification.'},servers:[{url:'/api'}],components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'}}},paths};
fs.writeFileSync(path.join(root,'docs/routes.json'),JSON.stringify(spec,null,2)+'\n');
console.log(`Documented ${Object.values(paths).reduce((n,p)=>n+Object.keys(p).length,0)} REST operations`);
