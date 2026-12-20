import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { randomUUID } from "node:crypto";
import { createTestApp, openTestDatabase } from "./testDatabase.js";
import { openDatabase } from "../server/legacySqlite.js";

const original={category:"bug",title:"Erro ao abrir o mapa",description:"Na tela de viagem, o mapa não carregou."};

test("migração SQLite 2 → 3 conserva preços comunitários e conta",()=>{
  const folder=mkdtempSync(join(tmpdir(),"abastece-feedback-migration-"));const filename=join(folder,"app.sqlite");
  let db=openDatabase(filename);
  try{
    db.exec("DROP TABLE feedback_reports; PRAGMA user_version=2");
    db.prepare("INSERT INTO users(id,username,password_hash,recovery_hash,created_at) VALUES(?,?,?,?,?)").run("u","motorista","hash","recovery","2026-12-01T00:00:00Z");
    db.prepare("INSERT INTO station_price_reports(id,user_id,municipality_id,station_name,station_key,reference,reference_key,price_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run("report","u",2306306,"Posto Teste","posto teste","Centro","centro",619,"2026-12-01T00:00:00Z","2026-12-01T00:00:00Z");
    db.close();db=openDatabase(filename);
    assert.equal(db.prepare("PRAGMA user_version").get().user_version,3);
    assert.equal(db.prepare("SELECT username FROM users WHERE id='u'").get().username,"motorista");
    assert.equal(db.prepare("SELECT price_cents FROM station_price_reports WHERE id='report'").get().price_cents,619);
    assert.equal(db.prepare("SELECT count(*) n FROM feedback_reports").get().n,0);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
  }finally{db.close();rmSync(folder,{recursive:true,force:true});}
});

test("reports: envio privado, validação, recibo, consulta do operador, exportação e exclusão",async t=>{
  const folder=mkdtempSync(join(tmpdir(),"abastece-feedback-"));const filename=join(folder,"app.sqlite");
  const {app,db}=await createTestApp({env:{},databasePath:filename,distPath:join(folder,"none"),fetchImpl:()=>{throw new Error("Rede externa proibida");}});
  const server=app.listen(0,"127.0.0.1");await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const cookies={};
  async function call(route,{who,method="GET",body}={}){
    const response=await fetch(base+route,{method,headers:{"X-Abastece-Request":"1",...(method!=="GET"?{"Content-Type":"application/json"}:{}),...(who&&cookies[who]?{Cookie:cookies[who]}:{})},...(method!=="GET"?{body:JSON.stringify(body??{})}:{})});
    if(who&&response.headers.get("set-cookie"))cookies[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json()};
  }
  const submit=(who,body)=>call("/api/reports",{who,method:"POST",body});
  let bug,suggestion;
  const requestId=randomUUID();
  try{
    await t.test("API exige conta, valida tipo, título, descrição e permite sugestão",async()=>{
      assert.equal((await call("/api/reports")).status,401);
      assert.equal((await submit(undefined,original)).status,401);
      assert.equal((await call("/api/health")).body.version,"2.0.0");
      for(const who of ["alice","bob"]){
        assert.equal((await call("/api/auth/register",{who,method:"POST",body:{username:who,password:"senha longa teste 123"}})).status,201);
      }
      for(const patch of [{category:"outro"},{title:"x"},{title:"a".repeat(121)},{description:"curta"},{description:"a".repeat(2001)},{description:123},{requestId:"invalid"}])assert.equal((await submit("alice",{...original,...patch})).status,400);
      const response=await submit("alice",{...original,requestId,user_id:"outra-conta"});
      assert.equal(response.status,201);bug=response.body.report;
      assert.equal(bug.title,original.title);assert.equal(bug.category,"bug");
      assert.ok(!("user_id" in bug)&&!("username" in bug));
      const b=await submit("bob",{category:"suggestion",title:"Favoritar posto",description:"Gostaria de poder salvar os postos favoritos."});
      assert.equal(b.status,201);suggestion=b.body.report;
    });
    await t.test("idempotência evita duplicação de envio e conteúdo não pode ser alterado",async()=>{
      const duplicate=await submit("alice",{...original,requestId});
      assert.equal(duplicate.status,200);assert.equal(duplicate.body.report.id,bug.id);
      assert.equal((await submit("alice",{...original,requestId,title:"Outro título"})).status,400);
      const own=await call("/api/reports",{who:"alice"});
      assert.deepEqual(own.body.reports.map(r=>r.id),[bug.id]);
      assert.deepEqual((await call("/api/reports",{who:"bob"})).body.reports.map(r=>r.id),[suggestion.id]);
    });
    await t.test("operador consulta ambos sem expor credenciais; exportação contém somente reports próprios",async()=>{
      const reportList=(await db.query('SELECT id,category,title,description,created_at AS "createdAt" FROM feedback_reports ORDER BY created_at DESC,id DESC')).rows;
      assert.deepEqual(new Set(reportList.map(r=>r.id)),new Set([bug.id,suggestion.id]));
      assert.ok(reportList.every(r=>!Object.hasOwn(r,"password_hash")&&!Object.hasOwn(r,"user_id")));
      const exported=(await call("/api/data/export",{who:"alice"})).body;
      assert.deepEqual(exported.feedbackReports.map(r=>r.id),[bug.id]);
    });
    await t.test("somente o autor pode excluir; exclusão da conta remove os próprios reports",async()=>{
      assert.equal((await call("/api/reports/"+bug.id,{who:"bob",method:"DELETE"})).status,404);
      assert.equal((await call("/api/reports/"+suggestion.id,{who:"bob",method:"DELETE"})).status,200);
      assert.equal((await call("/api/reports",{who:"bob"})).body.reports.length,0);
      assert.equal((await call("/api/reports",{who:"alice"})).body.reports.length,1);
      assert.equal((await call("/api/auth/account",{who:"alice",method:"DELETE",body:{currentPassword:"senha longa teste 123"}})).status,200);
      assert.equal((await db.prepare("SELECT count(*) n FROM feedback_reports").get()).n,0);
    });
  }finally{
    await new Promise(resolve=>server.close(resolve));await db.close();
    const reopened=await openTestDatabase(filename);
    try{assert.equal((await reopened.query("SELECT count(*)::int n FROM schema_migrations")).rows[0].n,5);assert.equal((await reopened.prepare("SELECT count(*) n FROM feedback_reports").get()).n,0);}
    finally{await reopened.close();rmSync(folder,{recursive:true,force:true});}
  }
});
