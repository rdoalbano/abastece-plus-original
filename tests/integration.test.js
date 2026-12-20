import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.js";
import { createTestApp, openTestDatabase } from "./testDatabase.js";


const pass="senha longa teste 123";
const newPass="uma nova frase aleatoria 381";
const now=new Date().toISOString();
const record={id:"example-record",date:now.slice(0,10),createdAt:now,vehicle:{id:"manual-a",marca:"Toyota",modelo:"Corolla",ano:2020,motor:"2.0",combustivel_tipo:"Flex"},fuel:"gasolina",amount:130,pricePerLiter:6.5,liters:999,odometer:50000,fullTank:true};
const prefs={selectedVehicle:{...record.vehicle,versao:"XEI",transmissao_tipo:"CVT",capacidade_tanque_litros:50},state:"ce",amount:"100",fuelPreference:"gasolina",manualPrices:{gasolina:"6,50"},manualConsumption:{},tankProfiles:{"id:manual-a":{level:50,updatedAt:now,capacityOverride:{liters:50,kind:"manual",label:"Manual",url:null}}}};

test("API real + PostgreSQL/PostGIS: autenticação, dados isolados, recuperação e persistência", async t=>{
  const folder=mkdtempSync(join(tmpdir(),"abastece-db-")),filename=join(folder,"test.sqlite");
  const {app,db}=await createTestApp({env:{},databasePath:filename,distPath:join(folder,"none"),fetchImpl:()=>{throw new Error("Rede externa proibida neste teste");}});
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const cookieState={a:"",b:""};
  async function call(path,{method="GET",body,who,headers={}}={}) {
    const options={method,headers:{"X-Abastece-Request":"1",...(method!=="GET"?{"Content-Type":"application/json"}:{}),...(who&&cookieState[who]?{Cookie:cookieState[who]}:{}),...headers},...(method!=="GET"?{body:JSON.stringify(body??{})}:{})};
    const response=await fetch(base+path,options);
    if(who&&response.headers.get("set-cookie"))cookieState[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie"),headers:response.headers};
  }
  let recovery,oldCookie;
  try{
    await t.test("bloqueia dados e integrações sem conta; valida origem e JSON",async()=>{
      assert.equal((await call("/api/data")).status,401);
      assert.equal((await call("/api/catalog/brands")).status,401);
      assert.equal((await call("/api/auth/register",{method:"POST",body:{username:"alice",password:pass},headers:{Origin:"https://externo.example"}})).status,403);
      assert.equal((await call("/api/auth/register",{method:"POST",body:{username:"alice",password:pass},headers:{"X-Abastece-Request":"0"}})).status,403);
      assert.equal((await call("/api/auth/register",{method:"POST",body:{username:"alice",password:"123"}})).status,400);
    });
    await t.test("registra contas com senha e recuperação protegidas; sessão HttpOnly",async()=>{
      const a=await call("/api/auth/register",{method:"POST",who:"a",body:{username:"Alice",password:pass}});
      assert.equal(a.status,201);assert.equal(a.body.user.username,"alice");assert.ok(a.body.recoveryCode);recovery=a.body.recoveryCode;oldCookie=cookieState.a;
      assert.match(a.cookie,/HttpOnly/i);assert.match(a.cookie,/SameSite=Strict/i);assert.equal(a.headers.get("cache-control"),"no-store");
      const row=(await db.prepare("SELECT * FROM users WHERE username='alice'").get());
      assert.notEqual(row.password_hash,pass);assert.ok(row.password_hash.startsWith("scrypt-v1:"));assert.notEqual(row.recovery_hash,recovery);
      assert.equal((await db.prepare("SELECT count(*) n FROM sessions WHERE token_hash=?").get(cookieState.a.split("=")[1])).n,0);
      const b=await call("/api/auth/register",{method:"POST",who:"b",body:{username:"bob",password:pass}});
      assert.equal(b.status,201);
      const duplicate=await call("/api/auth/register",{method:"POST",body:{username:"ALICE",password:pass}});
      assert.equal(duplicate.status,409);
    });
    await t.test("grava preferências e registros; calcula litros no servidor e impede conflito",async()=>{
      assert.deepEqual((await call("/api/data",{who:"a"})).body,{preferences:null,preferencesRevision:0,history:[]});
      assert.equal((await call("/api/preferences",{method:"PUT",who:"a",body:{preferences:prefs,revision:0}})).body.revision,1);
      assert.equal((await call("/api/preferences",{method:"PUT",who:"a",body:{preferences:prefs,revision:0}})).status,409);
      const result=await call("/api/fuel-records",{method:"POST",who:"a",body:record});
      assert.equal(result.status,201);assert.equal(result.body.record.liters,20);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:record})).status,200);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:{...record,amount:1}})).status,409);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:{...record,id:"bad",date:"2026-02-30"}})).status,400);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:{...record,id:"bad",fuel:"diesel"}})).status,400);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:{...record,id:"bad",amount:-1}})).status,400);
      const data=(await call("/api/data",{who:"a"})).body;
      assert.equal(data.history.length,1);assert.equal(data.preferences.selectedVehicle.modelo,"Corolla");assert.equal(data.preferences.tankProfiles["id:manual-a"].level,50);
    });
    await t.test("isola contas e permite exportação/importação explícita sem sobrescrever",async()=>{
      const empty=(await call("/api/data",{who:"b"})).body;
      assert.equal(empty.preferences,null);assert.equal(empty.history.length,0);
      assert.equal((await call("/api/fuel-records/example-record",{method:"DELETE",who:"b"})).status,404);
      assert.equal((await call("/api/data",{who:"a"})).body.history.length,1);
      const data=await call("/api/data/export",{who:"a"});
      assert.equal(data.body.history.length,1);assert.ok(!Object.hasOwn(data.body,"password_hash"));
      const imported=await call("/api/data/import",{method:"POST",who:"b",body:{preferences:prefs,history:[{...record,id:"bob-record"},{...record,id:"bob-old",fuel:"etanol"}]}});
      assert.equal(imported.status,200);assert.equal(imported.body.history[0].id,"bob-record");
      assert.equal(imported.body.history.length,1);assert.equal(imported.body.legacyBreaks.length,1);
      assert.equal((await call("/api/data/export",{who:"b"})).body.history.length,2);
      assert.equal((await call("/api/fuel-records",{method:"POST",who:"a",body:{...record,id:"unsupported",fuel:"etanol"}})).status,400);
      assert.equal((await call("/api/data/import",{method:"POST",who:"b",body:{preferences:prefs,history:[record]}})).status,409);
      assert.equal((await call("/api/data",{who:"a"})).body.history[0].id,"example-record");
      const brands=await call("/api/catalog/brands",{who:"a"});
      assert.equal(brands.status,200);assert.ok(brands.body.includes("TOYOTA"));
      const models=await call("/api/catalog/models?brand=TOYOTA",{who:"a"});assert.ok(models.body.includes("CAMRY"));
      const periods=await call("/api/catalog/periods?brand=TOYOTA&model=CAMRY",{who:"a"});assert.ok(periods.body.some(x=>x.id==="a:2020"));
      const versions=await call("/api/catalog/versions?brand=TOYOTA&model=CAMRY&period=a:2020",{who:"a"});assert.equal(versions.body[0].consumo_catalogo.urbano,8.3);
      assert.equal((await call("/api/catalog/vehicles/"+versions.body[0].id,{who:"a"})).body.capacidade_tanque_litros,60);
      assert.equal((await call("/api/route",{method:"POST",who:"a",body:{origin:{latitude:0,longitude:0},destination:{latitude:1,longitude:1}}})).status,503);
    });
    await t.test("logout, login, recuperação de uso único, alteração de senha e revogação",async()=>{
      assert.equal((await call("/api/auth/logout",{method:"POST",who:"a"})).status,200);
      assert.equal((await call("/api/data",{headers:{Cookie:oldCookie}})).status,401);
      assert.equal((await call("/api/auth/login",{method:"POST",who:"a",body:{username:"alice",password:"errada"}})).status,401);
      assert.equal((await call("/api/auth/login",{method:"POST",who:"a",body:{username:"alice",password:pass}})).status,200);
      oldCookie=cookieState.a;
      const recovered=await call("/api/auth/recover",{method:"POST",who:"a",body:{username:"alice",password:newPass,recoveryCode:recovery}});
      assert.equal(recovered.status,200);assert.notEqual(recovered.body.recoveryCode,recovery);
      assert.equal((await call("/api/data",{headers:{Cookie:oldCookie}})).status,401);
      assert.equal((await call("/api/auth/recover",{method:"POST",body:{username:"alice",password:pass,recoveryCode:recovery}})).status,401);
      assert.equal((await call("/api/auth/login",{method:"POST",body:{username:"alice",password:pass}})).status,401);
      assert.equal((await call("/api/auth/change-password",{method:"POST",who:"a",body:{currentPassword:newPass,password:pass}})).status,200);
      const regenerated=await call("/api/auth/recovery-code",{method:"POST",who:"a",body:{currentPassword:pass}});
      assert.equal(regenerated.status,200);assert.notEqual(regenerated.body.recoveryCode,recovered.body.recoveryCode);
    });
    await t.test("remoção de conta apaga registros e sessões",async()=>{
      assert.equal((await call("/api/auth/account",{method:"DELETE",who:"b",body:{currentPassword:"errada"}})).status,401);
      assert.equal((await call("/api/auth/account",{method:"DELETE",who:"b",body:{currentPassword:pass}})).status,200);
      assert.equal((await call("/api/data",{who:"b"})).status,401);
      assert.equal((await db.prepare("SELECT count(*) n FROM users").get()).n,1);
      assert.equal((await db.prepare("SELECT count(*) n FROM fuel_records").get()).n,1);
    });
  }finally{
    await new Promise(resolve=>server.close(resolve));await db.close();
    const reopened=await openTestDatabase(filename);
    try{assert.equal((await reopened.prepare("SELECT count(*) n FROM users").get()).n,1);assert.equal((await reopened.prepare("SELECT liters FROM fuel_records").get()).liters,20);assert.ok((await reopened.query("SELECT postgis_version()")).rows[0].postgis_version);}
    finally{await reopened.close();rmSync(folder,{recursive:true,force:true});}
  }
});

test("configuração HTTPS obrigatória em produção e cookie Secure",async()=>{
  await assert.rejects(()=>createApp({env:{NODE_ENV:"production"}}),/HTTPS/);
  const {app,db}=await createTestApp({env:{NODE_ENV:"production",APP_ORIGIN:"https://abastece.example"},databasePath:":memory:"});
  const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
  try{
    const r=await fetch(`http://127.0.0.1:${server.address().port}/api/auth/register`,{method:"POST",headers:{"Content-Type":"application/json","X-Abastece-Request":"1",Origin:"https://abastece.example"},body:JSON.stringify({username:"prodtest",password:pass})});
    assert.equal(r.status,201);assert.match(r.headers.get("set-cookie"),/__Host-abastece_session=/);assert.match(r.headers.get("set-cookie"),/Secure/i);assert.match(r.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  }finally{await new Promise(r=>server.close(r));await db.close();}
});
