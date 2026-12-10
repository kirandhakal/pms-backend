// Start Next.js locally. Supply WORKFLOW_BROWSER_URL, TEST_DATABASE_URL and a Playwright installation.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const express=require("express");
const {AppDataSource:db}=require("../dist/config/data-source");
const {createProject}=require("../dist/services/ProjectManagementService");
const {generateToken}=require("../dist/utils/auth");
const {errorHandler}=require("../dist/middlewares/errorHandler");
const projects=require("../dist/routes/project.routes").default;

test("manager publishes a stage and finds the project task on the workflow board",{skip:!process.env.WORKFLOW_BROWSER_URL || !process.env.TEST_DATABASE_URL},async()=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
  const origin=process.env.WORKFLOW_BROWSER_URL;
  db.setOptions({url:process.env.TEST_DATABASE_URL,synchronize:false});
  await db.initialize();
  let server,browser,page;
  try {
    await db.runMigrations();
    const org={id:randomUUID(),name:"Museum"};
    const [user]=await db.query("INSERT INTO users(name,email,password) VALUES ('Curator',$1,'fixture') RETURNING id,name",[org.id+"@museum.test"]);
    await db.query("INSERT INTO teams(id,name) VALUES ($1,$2)",[org.id,org.name]);
    await db.query('INSERT INTO organizations(id,name,slug,"ownerId") VALUES ($1,$2,$4,$3)',[org.id,org.name,user.id,org.id]);
    const project=await createProject(user.id,org.id,{name:"Exhibition",plan:{code:"EX",methodology:"custom",stages:[{name:"Collect"},{name:"Display"}]}});
    const token=generateToken({id:user.id});
    await db.query('INSERT INTO sessions("userId",token,"expiresAt") VALUES($1,$2,now()+interval \'1 hour\')',[user.id,token]);
    const app=express();app.use(express.json());app.use("/api/projects",projects);app.use(errorHandler);
    server=await new Promise(resolve=>{const listener=app.listen(0,"127.0.0.1",()=>resolve(listener));});
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:["--no-sandbox"]});
    const context=await browser.newContext();
    await context.addCookies([{name:"auth-session",value:"1",url:origin}]);
    await context.addInitScript(token=>localStorage.setItem("accessToken",token),token);
    page=await context.newPage();page.setDefaultTimeout(30000);
    await page.route("**/api/**",async route=>{
      const url=new URL(route.request().url());
      if(url.pathname.startsWith("/api/projects")) {
        const response=await route.fetch({url:"http://127.0.0.1:"+server.address().port+url.pathname+url.search});
        return route.fulfill({response});
      }
      return route.fulfill({json:url.pathname==="/api/auth/me"?{...user,organizations:[org]}:url.pathname==="/api/me/organizations"?[org]:[]});
    });
    await page.goto(origin+"/user/workflow?workspace="+org.id+"&project="+project.id,{timeout:90000});
    await page.getByRole("button",{name:"Edit workflow",exact:true}).click();
    await page.getByRole("button",{name:"Add stage",exact:true}).click();
    await page.locator("summary").filter({hasText:"New stage"}).click();
    await page.getByLabel("Name",{exact:true}).last().fill("Conservation");
    page.once("dialog",d=>d.accept());
    await page.getByRole("button",{name:"Preview and publish"}).click();
    await page.getByText("custom · Version 1").waitFor();
    await page.getByText("Create task",{exact:true}).first().click();
    await page.getByLabel("Task name").fill("Hang portrait");
    await page.getByRole("button",{name:"Create task",exact:true}).click();
    await page.getByRole("button",{name:/Hang portrait/}).waitFor();
    await page.getByLabel("View",{exact:true}).selectOption("list");
    await page.getByLabel("Search tasks").fill("absent");
    assert.equal(await page.getByRole("button",{name:/Hang portrait/}).count(),0);
    await page.getByLabel("Search tasks").fill("");
    await page.getByLabel("Active Project").selectOption("all");
    await page.getByRole("button",{name:"Hang portrait",exact:true}).click();
    await page.getByRole("dialog",{name:"Task details"}).waitFor();
    const [stored]=await db.query("SELECT config FROM project_workflow_versions WHERE project_id=$1 AND version=1",[project.id]);
    assert.equal(stored.config.at(-1).name,"Conservation");
  }finally{
    await page?.unrouteAll({behavior:"wait"});
    await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await db.destroy();
  }
});
