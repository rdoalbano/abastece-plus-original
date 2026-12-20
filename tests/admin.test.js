import test from "node:test";
import assert from "node:assert/strict";
import {createTestApp} from "./testDatabase.js";
import {setAdmin} from "../server/admin.js";
import {migrateDatabase} from "../server/database.js";

test("admin: migração sem perda, permissão por operador, filtros, edição, privacidade, moderação e revogação",async()=>{
  const {app,db}=await createTestApp({env:{}});
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const cookies={};
  async function call(path,who,method="GET",body={},csrf=true){
    const response=await fetch(base+path,{method,headers:{...(cookies[who]?{Cookie:cookies[who]}:{}),...(csrf?{"X-Abastece-Request":"1"}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method==="GET"?{}:{body:JSON.stringify(body)})});
    if(response.headers.get("set-cookie"))cookies[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json()};
  }
  const password="senha bem longa para testes";
  try {
    for(const username of ["owner","driver"]){
      assert.equal((await call("/api/auth/register",username,"POST",{username,password,role:"admin",isAdmin:true})).status,201);
    }
    const report=(await call("/api/reports","driver","POST",{category:"bug",title:"Mapa com erro",description:"O mapa do aplicativo não foi exibido."})).body.report;
    const suggestion=(await call("/api/reports","owner","POST",{category:"suggestion",title:"Novo recurso",description:"Seria útil poder favoritar postos."})).body.report;
    const publication=(await call("/api/community/prices","driver","POST",{municipalityId:2306306,stationName:"Posto Teste",reference:"Centro",priceCents:601,fuel:"gasolina"})).body.report;
    // Simula o esquema anterior a partir dos dados existentes e reaplica a migration 003.
    await db.exec("DROP TABLE admin_users; ALTER TABLE feedback_reports DROP COLUMN status,DROP COLUMN priority,DROP COLUMN admin_note,DROP COLUMN reviewed_at; DROP INDEX station_reports_admin_date; DELETE FROM schema_migrations WHERE version='003_admin.sql';");
    await migrateDatabase(db);
    assert.equal((await db.prepare("SELECT status FROM feedback_reports WHERE id=?").get(report.id)).status,"pending");
    assert.equal((await call("/api/admin/overview",undefined)).status,401);
    for(const route of ["/api/admin/me","/api/admin/overview","/api/admin/reports","/api/admin/community"]){
      assert.equal((await call(route,"driver")).status,403);
      assert.equal((await call(route,"owner")).status,403);
    }
    assert.equal((await call("/api/admin/reports/"+report.id,"driver","PATCH",{status:"resolved",priority:"normal",adminNote:"inválido"})).status,403);
    assert.equal((await call("/api/admin/community/"+publication.id,"driver","DELETE")).status,403);
    assert.equal(await setAdmin(db,"owner",true),true);
    assert.equal((await call("/api/admin/me","owner")).status,401);
    assert.equal((await call("/api/auth/login","owner","POST",{username:"owner",password})).status,200);
    assert.equal((await call("/api/admin/me","owner")).status,200);
    const overview=(await call("/api/admin/overview","owner")).body;
    assert.equal(overview.total,2);assert.equal(overview.pending,2);assert.equal(overview.users,2);assert.equal(overview.publications,1);
    const adminReports=(await call("/api/admin/reports","owner")).body;
    assert.equal(adminReports.total,2);assert.deepEqual(new Set(adminReports.items.map(r=>r.id)),new Set([report.id,suggestion.id]));
    assert.equal((await call("/api/admin/reports?category=suggestion","owner")).body.total,1);
    assert.equal((await call("/api/admin/reports?category=invalid","owner")).status,400);
    assert.equal((await call("/api/admin/reports?from=2026-02-30","owner")).status,400);
    assert.equal((await call("/api/admin/reports?from=2026-12-31&to=2026-01-01","owner")).status,400);
    const patch={status:"resolved",priority:"high",adminNote:"Nota interna de teste"};
    assert.equal((await call("/api/admin/reports/"+report.id,"owner","PATCH",patch,false)).status,403);
    assert.equal((await call("/api/admin/reports/"+report.id,"owner","PATCH",{...patch,status:"invalid"})).status,400);
    assert.equal((await call("/api/admin/reports/"+report.id,"owner","PATCH",patch)).status,200);
    const filtered=(await call("/api/admin/reports?status=resolved&priority=high","owner")).body;
    assert.equal(filtered.total,1);assert.equal(filtered.items[0].adminNote,patch.adminNote);
    assert.equal((await call("/api/admin/overview","owner")).body.resolved,1);
    const own=(await call("/api/reports","driver")).body.reports;
    assert.equal(own.length,1);assert.ok(!Object.hasOwn(own[0],"adminNote"));assert.ok(!Object.hasOwn(own[0],"admin_note"));
    assert.equal((await call("/api/admin/community?fuel=gasolina","owner")).body.total,1);
    assert.equal((await call("/api/admin/community/"+publication.id,"owner","DELETE")).status,200);
    assert.equal((await call("/api/admin/community","owner")).body.total,0);
    assert.equal((await call("/api/community/prices?municipalityId=2306306","driver")).body.reports.length,0);
    assert.equal((await call("/api/admin/reports/"+report.id,"owner","DELETE")).status,200);
    assert.equal((await call("/api/reports","driver")).body.reports.length,0);
    assert.equal(await setAdmin(db,"owner",false),true);
    assert.equal((await call("/api/admin/me","owner")).status,401);
    assert.equal((await call("/api/auth/login","owner","POST",{username:"owner",password})).status,200);
    assert.equal((await call("/api/admin/reports","owner")).status,403);
  }finally{await new Promise(resolve=>server.close(resolve));await db.close();}
});
