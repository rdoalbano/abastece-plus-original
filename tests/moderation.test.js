import test from "node:test";
import assert from "node:assert/strict";
import {createTestApp} from "./testDatabase.js";
import {setAdmin} from "../server/admin.js";
import {migrateDatabase} from "../server/database.js";

test("moderação: cadastro, migração, autorização, advertência, suspensão automática, banimento, recuperação, desbanimento e exclusão em cascata",async()=>{
  const {app,db}=await createTestApp({env:{}});
  const server=app.listen(0,"127.0.0.1");
  await new Promise(r=>server.once("listening",r));
  const base="http://127.0.0.1:"+server.address().port,cookies={};
  const password="senha longa de moderação";
  async function call(path,who,method="GET",body={},csrf=true){
    const response=await fetch(base+path,{method,headers:{...(cookies[who]?{Cookie:cookies[who]}:{}),...(csrf?{"X-Abastece-Request":"1"}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method==="GET"?{}:{body:JSON.stringify(body)})});
    if(response.headers.get("set-cookie"))cookies[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json()};
  }
  async function register(username){
    const result=await call("/api/auth/register",username,"POST",{username,password});
    assert.equal(result.status,201);return result.body;
  }
  try{
    const owner=await register("owner"),driver=await register("driver"),other=await register("other");
    const id=driver.user.id;
    assert.equal((await call("/api/reports","driver","POST",{category:"bug",title:"Mapa falhou",description:"O mapa não apareceu no aplicativo."})).status,201);
    assert.equal((await call("/api/community/prices","driver","POST",{municipalityId:2306306,stationName:"Posto Teste",reference:"Centro",priceCents:601,fuel:"gasolina"})).status,201);
    await db.exec("DROP TABLE moderation_events, account_moderation, moderation_deletions; DELETE FROM schema_migrations WHERE version='005_moderation.sql';");
    await migrateDatabase(db);
    assert.equal((await call("/api/auth/account-status","driver")).body.status,"active");
    assert.equal((await call("/api/admin/users","other")).status,403);
    assert.equal((await call("/api/admin/users/"+id+"/moderation","other","POST",{action:"ban",reason:"Sem autorização"})).status,403);
    await setAdmin(db,"owner",true);
    assert.equal((await call("/api/auth/login","owner","POST",{username:"owner",password})).status,200);
    const list=await call("/api/admin/users","owner");
    assert.equal(list.status,200);assert.equal(Number(list.body.summary.total),3);assert.equal(Number(list.body.summary.active),3);
    assert.equal((await call("/api/admin/users?search="+id,"owner")).body.total,1);
    const detail=(await call("/api/admin/users/"+id,"owner")).body;
    assert.equal(detail.user.reports,1);assert.equal(detail.user.publications,1);
    assert.equal((await call("/api/admin/reports?userId="+id,"owner")).body.total,1);
    assert.equal((await call("/api/admin/community?userId="+id,"owner")).body.total,1);
    const path="/api/admin/users/"+id+"/moderation";
    assert.equal((await call("/api/admin/users/"+owner.user.id+"/moderation","owner","POST",{action:"ban",reason:"Não permitido"})).status,409);
    assert.equal((await call(path,"owner","POST",{action:"warn",reason:"x"})).status,400);
    assert.equal((await call(path,"owner","POST",{action:"warn",reason:"Aviso sem CSRF"},false)).status,403);
    assert.equal((await call(path,"owner","POST",{action:"warn",reason:"Informe preços corretos"})).status,200);
    assert.equal((await call("/api/auth/account-status","driver")).body.status,"warned");
    assert.equal((await call("/api/reports","driver")).status,200);
    assert.equal((await call("/api/admin/users?status=warned","owner")).body.total,1);
    assert.equal((await call(path,"owner","POST",{action:"suspend",reason:"Prazo inválido",days:0})).status,400);
    assert.equal((await call(path,"owner","POST",{action:"suspend",reason:"Reincidência no uso indevido",days:2})).status,200);
    assert.equal((await call("/api/reports","driver")).status,401);
    assert.equal((await call("/api/auth/login","driver","POST",{username:"driver",password})).status,200);
    const state=(await call("/api/auth/account-status","driver")).body;
    assert.equal(state.status,"suspended");assert.ok(state.suspendedUntil>Date.now());assert.equal(state.restricted,true);
    assert.equal(state.total,2);assert.ok(!Object.hasOwn(state.history[0],"operator"));
    assert.equal((await call("/api/reports","driver")).body.code,"ACCOUNT_RESTRICTED");
    assert.equal((await call("/api/community/prices?municipalityId=2306306","driver")).status,403);
    assert.equal((await call("/api/data/export","driver")).status,200);
    await assert.rejects(setAdmin(db,"driver",true));
    await db.prepare("UPDATE account_moderation SET suspended_until=? WHERE user_id=?").run(Date.now()-1000,id);
    assert.equal((await call("/api/auth/account-status","driver")).body.status,"active");
    assert.equal((await call("/api/reports","driver")).status,200);
    assert.equal((await call(path,"owner","POST",{action:"ban",reason:"Infração grave confirmada"})).status,200);
    assert.equal((await call("/api/auth/login","driver","POST",{username:"driver",password})).status,200);
    assert.equal((await call("/api/auth/account-status","driver")).body.status,"banned");
    const reset=await call("/api/auth/recover","driver","POST",{username:"driver",password:"nova senha longa",recoveryCode:driver.recoveryCode});
    assert.equal(reset.status,200);assert.equal(reset.body.accountStatus.status,"banned");
    assert.equal((await call("/api/reports","driver")).status,403);
    assert.equal((await call(path,"owner","POST",{action:"restore",reason:"Revisão administrativa concluída"})).status,200);
    assert.equal((await call("/api/auth/login","driver","POST",{username:"driver",password:"nova senha longa"})).status,200);
    assert.equal((await call("/api/auth/account-status","driver")).body.status,"active");
    assert.equal((await call("/api/reports","driver")).status,200);
    assert.equal((await call("/api/auth/account-status","other")).body.total,0);
    assert.equal((await call("/api/admin/users/"+id,"owner")).body.history[0].operator,"owner");
    const deletePath="/api/admin/users/"+id;
    assert.equal((await call(deletePath,"owner","DELETE",{reason:"Exclusão após revisão",confirmation:"driver",currentPassword:"errada"})).status,401);
    assert.equal((await call(deletePath,"owner","DELETE",{reason:"Exclusão após revisão",confirmation:"outro",currentPassword:password})).status,400);
    assert.equal((await call(deletePath,"owner","DELETE",{reason:"Exclusão após revisão",confirmation:"driver",currentPassword:password})).status,200);
    for(const table of ["sessions","feedback_reports","station_price_reports","account_moderation","moderation_events","recovery_contacts"]){
      assert.equal(Number((await db.prepare("SELECT count(*) AS total FROM "+table+" WHERE user_id=?").get(id)).total),0,table);
    }
    assert.equal((await db.prepare("SELECT id FROM users WHERE id=?").get(id)),undefined);
    assert.equal((await call("/api/admin/users/"+id,"owner")).status,404);
    assert.equal((await call("/api/admin/users","owner")).body.total,2);
    assert.equal((await call("/api/auth/account-status","driver")).status,401);
    const receipt=(await call("/api/admin/users/deletions","owner")).body.items[0];
    assert.equal(receipt.targetId,id);assert.equal(receipt.operator,"owner");assert.ok(!Object.hasOwn(receipt,"username"));
    assert.equal((await call("/api/admin/users/deletions","other")).status,403);
    assert.ok(other.user.id);
  }finally{await new Promise(r=>server.close(r));await db.close();}
});
