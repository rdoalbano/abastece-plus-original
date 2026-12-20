import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestApp, openTestDatabase } from "./testDatabase.js";
import { openDatabase } from "../server/legacySqlite.js";
import { municipalityById, municipalitiesIn } from "../src/data/municipalities.js";
import { parsePriceCents, communityPriceAge, isCommunityPriceOld } from "../src/utils/communityPrices.js";
import { cleanPreferences } from "../server/validation.js";

const itapaje=municipalitiesIn("ce").find(([,name])=>name==="Itapajé")[0];
const fortaleza=municipalitiesIn("ce").find(([,name])=>name==="Fortaleza")[0];
const otherState=municipalitiesIn("sp")[0][0];
const pwd="senha longa teste 123";
const baseReport={municipalityId:itapaje,stationName:"Posto São José",reference:"Centro",priceCents:619};

test("lista IBGE local e parser de preços sem arredondamento ambíguo",()=>{
  assert.equal(municipalityById(itapaje).name,"Itapajé");
  assert.equal(municipalityById(itapaje).uf,"ce");
  assert.equal(municipalityById(9999999),null);
  for(const [input,cents] of [["6,19",619],["6.19",619],["6",600],["6,1",610],["30,00",3000],["1",100]])assert.equal(parsePriceCents(input),cents);
  for(const v of ["", "0,01","31","6,199","-6,19","6e0","R$6","6,","6.1.1"])assert.equal(parsePriceCents(v),null);
  const now=Date.parse("2026-12-19T12:00:00Z");
  assert.equal(communityPriceAge("2026-12-19T11:00:00Z",now),"Há 1 h");
  assert.equal(isCommunityPriceOld("2026-12-17T12:00:00Z",now),true);
  assert.equal(cleanPreferences({communityMunicipalityId:itapaje}).communityMunicipalityId,itapaje);
  assert.equal(cleanPreferences({communityMunicipalityId:9999999}).communityMunicipalityId,null);
});

test("migração SQLite v1 → v3 preserva contas, preferências e histórico",()=>{
  const folder=mkdtempSync(join(tmpdir(),"abastece-community-migrate-"));
  const path=join(folder,"app.sqlite");
  let db=openDatabase(path);
  try{
    db.exec("DROP TABLE station_price_reports; PRAGMA user_version=1");
    db.prepare("INSERT INTO users(id,username,password_hash,recovery_hash,created_at) VALUES(?,?,?,?,?)").run("old","antigo","hash","recovery","2026-12-01T00:00:00Z");
    db.prepare("INSERT INTO user_preferences(user_id,settings,updated_at) VALUES(?,?,?)").run("old",'{"state":"ce","amount":"50"}',"2026-12-01T00:00:00Z");
    db.prepare("INSERT INTO fuel_records(user_id,id,date,created_at,fuel,amount,price_per_liter,liters,full_tank) VALUES(?,?,?,?,?,?,?,?,?)").run("old","record","2026-12-01","2026-12-01T00:00:00Z","gasolina",60,6,10,0);
    db.close(); db=openDatabase(path);
    assert.equal(db.prepare("PRAGMA user_version").get().user_version,3);
    assert.equal(db.prepare("SELECT username FROM users WHERE id='old'").get().username,"antigo");
    assert.equal(db.prepare("SELECT settings FROM user_preferences WHERE user_id='old'").get().settings,'{"state":"ce","amount":"50"}');
    assert.equal(db.prepare("SELECT liters FROM fuel_records WHERE user_id='old'").get().liters,10);
    assert.equal(db.prepare("SELECT count(*) n FROM station_price_reports").get().n,0);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
  } finally {db.close();rmSync(folder,{recursive:true,force:true});}
});

test("comunidade real: contas distintas, município, atualizações e privacidade",async t=>{
  const folder=mkdtempSync(join(tmpdir(),"abastece-community-")),path=join(folder,"app.sqlite");
  const {app,db}=await createTestApp({env:{},databasePath:path,distPath:join(folder,"none"),fetchImpl:()=>{throw Error("Não deve consultar a rede");}});
  const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
  const base="http://127.0.0.1:"+server.address().port;
  const cookies={};
  async function call(route,{who,method="GET",body}={}){
    const response=await fetch(base+route,{method,headers:{"X-Abastece-Request":"1",...(method!=="GET"?{"Content-Type":"application/json"}:{}),...(who&&cookies[who]?{Cookie:cookies[who]}:{})},...(method!=="GET"?{body:JSON.stringify(body??{})}:{})});
    if(who&&response.headers.get("set-cookie"))cookies[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json()};
  }
  const feed=(id=itapaje,sort="recent",page=1)=>`/api/community/prices?municipalityId=${id}&sort=${sort}&page=${page}`;
  const publish=(who,body=baseReport)=>call("/api/community/prices",{who,method:"POST",body});
  let a,b,c;
  try{
    await t.test("API protegida, cidades válidas e feed vazio sem dados fictícios",async()=>{
      assert.equal((await call(feed())).status,401);
      assert.equal((await publish(undefined)).status,401);
      for(const who of ["alice","bob"]){
        assert.equal((await call("/api/auth/register",{who,method:"POST",body:{username:who,password:pwd}})).status,201);
      }
      const empty=await call(feed(),{who:"alice"});
      assert.equal(empty.status,200);assert.deepEqual(empty.body.reports,[]);
      assert.equal((await call(feed(9999999),{who:"alice"})).status,400);
      assert.equal((await call(feed(itapaje,"bad"),{who:"alice"})).status,400);
      assert.equal((await call(feed(itapaje,"recent",0),{who:"alice"})).status,400);
      for(const patch of [{municipalityId:0},{stationName:" "},{stationName:"x".repeat(101)},{priceCents:0},{priceCents:99999},{priceCents:"619"},{priceCents:619.2},{reference:33}])assert.equal((await publish("alice",{...baseReport,...patch})).status,400);
    });
    await t.test("publicação de uma conta aparece para outra sem revelar identidade",async()=>{
      const aResult=await publish("alice");assert.equal(aResult.status,201);a=aResult.body.report;
      assert.equal(a.mine,true);assert.equal(a.municipality,"Itapajé");assert.equal(a.priceCents,619);
      const other=await call(feed(),{who:"bob"});
      assert.equal(other.body.reports.length,1);assert.equal(other.body.reports[0].mine,false);
      assert.equal(other.body.reports[0].id,a.id);
      for(const key of ["user_id","userId","username","password_hash","recovery_hash"])assert.ok(!(key in other.body.reports[0]));
      const bResult=await publish("bob",{...baseReport,stationName:"Posto Avenida",priceCents:589});assert.equal(bResult.status,201);b=bResult.body.report;
      const mine=await call(feed(itapaje,"price"),{who:"alice"});
      assert.deepEqual(mine.body.reports.map(r=>r.priceCents),[589,619]);
      assert.deepEqual(mine.body.reports.map(r=>r.mine),[false,true]);
    });
    await t.test("municípios e estados isolados; atualização própria sem duplicar",async()=>{
      assert.equal((await publish("bob",{...baseReport,municipalityId:fortaleza})).status,201);
      assert.equal((await publish("bob",{...baseReport,municipalityId:otherState})).status,201);
      assert.equal((await call(feed(fortaleza),{who:"alice"})).body.reports.length,1);
      assert.equal((await call(feed(otherState),{who:"alice"})).body.reports.length,1);
      assert.equal((await call(feed(),{who:"alice"})).body.reports.length,2);
      const updated=await publish("alice",{...baseReport,stationName:"POSTO SAO JOSE",reference:"CENTRO",priceCents:629});
      assert.equal(updated.status,200);assert.equal(updated.body.report.id,a.id);
      assert.equal(updated.body.report.priceCents,629);assert.equal(updated.body.updated,true);
      assert.equal((await call(feed(),{who:"bob"})).body.reports.length,2);
      // Uma referência diferente representa outro estabelecimento. Outro motorista também pode publicar o mesmo nome.
      assert.equal((await publish("alice",{...baseReport,reference:"BR-222"})).status,201);
      const cResult=await publish("bob",{...baseReport,priceCents:605});assert.equal(cResult.status,201);c=cResult.body.report;
      assert.equal((await call(feed(),{who:"alice"})).body.reports.length,4);
    });
    await t.test("exclusão somente pelo dono e exportação apenas das contribuições próprias",async()=>{
      assert.equal((await call("/api/community/prices/"+a.id,{who:"bob",method:"DELETE"})).status,404);
      assert.equal((await call("/api/community/prices/"+b.id,{who:"bob",method:"DELETE"})).status,200);
      const exported=await call("/api/data/export",{who:"alice"});
      assert.equal(exported.status,200);assert.equal(exported.body.communityReports.length,2);
      assert.ok(exported.body.communityReports.every(r=>r.mine&&!('userId' in r)&&!('username' in r)));
      assert.equal((await call(feed(),{who:"alice"})).body.reports.length,3);
    });
    await t.test("listagem paginada, corte de sete dias e cascata ao excluir conta",async()=>{
      await db.prepare("UPDATE station_price_reports SET updated_at=? WHERE id=?").run(new Date(Date.now()-8*86400000).toISOString(),c.id);
      assert.equal((await call(feed(),{who:"alice"})).body.reports.length,2);
      const bobId=(await db.prepare("SELECT id FROM users WHERE username='bob'").get()).id;
      const insert=db.prepare("INSERT INTO station_price_reports(id,user_id,municipality_id,station_name,station_key,reference,reference_key,price_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)");
      const now=new Date().toISOString();
      for(let i=0;i<25;i++)await insert.run("test-"+i,bobId,itapaje,"Posto "+i,"posto "+i,"","",640+i,now,now);
      const first=(await call(feed(itapaje,"price",1),{who:"alice"})).body,second=(await call(feed(itapaje,"price",2),{who:"alice"})).body;
      assert.equal(first.reports.length,24);assert.equal(first.hasMore,true);
      assert.equal(second.reports.length,3);assert.equal(second.hasMore,false);
      assert.equal(new Set([...first.reports,...second.reports].map(r=>r.id)).size,27);
      assert.equal((await call("/api/auth/account",{who:"bob",method:"DELETE",body:{currentPassword:pwd}})).status,200);
      assert.equal((await call(feed(),{who:"alice"})).body.reports.length,2);
      assert.equal((await db.prepare("SELECT count(*) n FROM station_price_reports WHERE user_id=?").get(bobId)).n,0);
    });
  }finally{
    await new Promise(r=>server.close(r));await db.close();
    const reopened=await openTestDatabase(path);
    try{assert.equal((await reopened.prepare("SELECT count(*) n FROM station_price_reports").get()).n,2);assert.equal((await reopened.query("SELECT count(*)::int n FROM schema_migrations")).rows[0].n,5);}
    finally{await reopened.close();rmSync(folder,{recursive:true,force:true});}
  }
});
