import test from "node:test";
import assert from "node:assert/strict";
import {createTestApp} from "./testDatabase.js";
import {buildOverpassQuery,parseOsmStations} from "../server/trips.js";
import {municipalitiesIn} from "../src/data/municipalities.js";

const pwd="frase de senha longa 2026";
const city=municipalitiesIn("ce").find(([,name])=>name==="Itapajé")[0];
const other=municipalitiesIn("ce").find(([,name])=>name==="Fortaleza")[0];
const origin={latitude:-3.68,longitude:-39.58,label:"Origem teste"};
const destination={latitude:-3.68,longitude:-39.48,label:"Destino teste"};
const geometry={type:"LineString",coordinates:[[-39.58,-3.68],[-39.53,-3.68],[-39.48,-3.68]]};
const routeResponse={features:[{properties:{summary:{distance:12000,duration:900}},geometry}]};
const makeStation=(id,lat,lon,name="Posto Teste")=>({type:"node",id,lat,lon,tags:{amenity:"fuel",name}});
const data={elements:[
  makeStation(1,-3.675,-39.55,"Posto perto"),
  makeStation(2,-3.74,-39.52,"Posto fora do corredor"),
  makeStation(3,-3.681,-39.49,"Posto final"),
  makeStation(1,-3.675,-39.55,"Duplicado"),
  {type:"way",id:4,center:{lat:-3.682,lon:-39.57},tags:{amenity:"fuel",brand:"Posto de marca","addr:city":"Cidade teste"}},
  {type:"node",id:5,lat:-3.68,lon:-39.56,tags:{amenity:"restaurant"}},
]};
test("consulta Overpass utiliza toda a linha e elimina objetos sem coordenada/posto",()=>{
  const query=buildOverpassQuery(geometry.coordinates);
  assert.match(query,/around:2200,-3\.68000,-39\.58000,-3\.68000,-39\.53000,-3\.68000,-39\.48000/);
  assert.equal(parseOsmStations(data).stations.length,4);
  assert.throws(()=>parseOsmStations({remark:"timeout",elements:[]}),/incompleta/);
  assert.throws(()=>buildOverpassQuery(Array.from({length:1201},()=>[0,0])),/extensa/);
});

test("API PostgreSQL/PostGIS: viagens privadas, ranking municipal e corredor de rota",async t=>{
  let requestCount=0,upstreamFails=false;
  const fetchImpl=async(url,init)=>{
    if(url.includes("/directions/")){
      assert.deepEqual(JSON.parse(init.body).coordinates,[[origin.longitude,origin.latitude],[destination.longitude,destination.latitude]]);
      return Response.json(routeResponse);
    }
    if(url.includes("/pelias/v1/reverse"))return Response.json({features:[{properties:{label:"Itapajé, Ceará, Brasil",localadmin:"Itapajé",region_a:"CE"}}]});
    if(url.includes("overpass")){
      requestCount++;assert.match(init.body.get("data"),/amenity.*fuel/);
      return upstreamFails?new Response("Unavailable",{status:503}):Response.json(data);
    }
    throw new Error("Unexpected upstream");
  };
  const {app,db}=await createTestApp({env:{ORS_API_KEY:"test-only",OVERPASS_URL:"https://overpass.example/api/interpreter"},fetchImpl});
  const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
  const base="http://127.0.0.1:"+server.address().port,cookies={};
  async function call(path,who,method="GET",body){
    const r=await fetch(base+path,{method,headers:{"X-Abastece-Request":"1",...(who&&cookies[who]?{Cookie:cookies[who]}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method==="GET"?{}:{body:JSON.stringify(body??{})})});
    if(who&&r.headers.get("set-cookie"))cookies[who]=r.headers.get("set-cookie").split(";")[0];
    return {status:r.status,body:await r.json()};
  }
  let routeId;
  const v={id:"manual-test",marca:"Toyota",modelo:"Corolla",ano:2020,combustivel_tipo:"Gasolina"};
  const payload=()=>({routeId,roundTrip:false,vehicle:v,fuel:"gasolina",consumption:12,fuelPrice:6});
  try{
    await t.test("autenticação, validação de senha longa e isolamento inicial",async()=>{
      assert.equal((await call("/api/trips")).status,401);
      assert.equal((await call("/api/community/ranking?municipalityId="+city)).status,401);
      assert.equal((await call("/api/auth/register","a","POST",{username:"tester-a",password:"123456"})).status,400);
      for(const who of ["a","b"])assert.equal((await call("/api/auth/register",who,"POST",{username:"tester-"+who,password:pwd})).status,201);
      assert.equal((await call("/api/reverse-geocode?latitude=-3.68&longitude=-39.58","a")).body.locality,"Itapajé");
      assert.deepEqual((await call("/api/trips","a")).body.trips,[]);
    });
    await t.test("rota calculada, PostGIS filtra postos a até 2 km, cache e permissão",async()=>{
      const r=await call("/api/route","a","POST",{origin,destination});
      assert.equal(r.status,200,JSON.stringify(r.body));routeId=r.body.routeId;assert.ok(routeId);
      assert.equal((await call(`/api/route/${routeId}/stations`,"b","POST")).status,404);
      const nearby=await call(`/api/route/${routeId}/stations`,"a","POST");
      assert.equal(nearby.status,200,JSON.stringify(nearby.body));
      assert.deepEqual(nearby.body.stations.map(x=>x.id),["way/4","node/1","node/3"]);
      assert.ok(nearby.body.stations.every(x=>x.distanceFromRoute<2));
      assert.ok(nearby.body.stations[0].kmAlongRoute<nearby.body.stations[1].kmAlongRoute);
      assert.equal((await call(`/api/route/${routeId}/stations`,"a","POST")).status,200);
      assert.equal(requestCount,1);
    });
    await t.test("viagens são fotografias privadas; servidor calcula custo e atualiza sem duplicar",async()=>{
      assert.equal((await call("/api/trips","b","POST",payload())).status,404);
      assert.equal((await call("/api/trips","a","POST",{...payload(),consumption:0})).status,400);
      const first=await call("/api/trips","a","POST",{...payload(),distance:999,cost:1});
      assert.equal(first.status,201,JSON.stringify(first.body));assert.equal(first.body.trip.distance,12);assert.equal(first.body.trip.liters,1);assert.equal(first.body.trip.cost,6);
      const updated=await call("/api/trips","a","POST",{...payload(),roundTrip:true});
      assert.equal(updated.status,200);assert.equal(updated.body.trip.distance,24);assert.equal(updated.body.trip.duration,30);assert.equal(updated.body.trip.cost,12);
      assert.equal((await call("/api/trips","a")).body.trips.length,1);
      assert.deepEqual((await call("/api/trips","b")).body.trips,[]);
      assert.equal((await call("/api/trips/"+routeId,"b","DELETE")).status,404);
      assert.equal((await call("/api/data/export","a")).body.trips[0].id,routeId);
      assert.deepEqual((await call("/api/data/export","b")).body.trips,[]);
    });
    await t.test("ranking usa preço recente da mesma referência, exclui dados antigos e outras cidades",async()=>{
      const publish=(who,stationName,reference,priceCents,municipalityId=city)=>call("/api/community/prices",who,"POST",{stationName,reference,priceCents,municipalityId});
      const a=await publish("a","Posto A","Centro",550);assert.equal(a.status,201);
      await db.query("UPDATE station_price_reports SET updated_at=$1 WHERE id=$2",[new Date(Date.now()-60000).toISOString(),a.body.report.id]);
      assert.equal((await publish("b","Posto A","Centro",650)).status,201);
      assert.equal((await publish("a","Posto B","BR-222",595)).status,201);
      assert.equal((await publish("a","Posto C","Centro",500,other)).status,201);
      const stale=await publish("b","Posto Antigo","Centro",430);assert.equal(stale.status,201);
      await db.query("UPDATE station_price_reports SET updated_at=$1 WHERE id=$2",[new Date(Date.now()-8*86400000).toISOString(),stale.body.report.id]);
      const ranked=await call("/api/community/ranking?municipalityId="+city,"a");assert.equal(ranked.status,200);
      assert.deepEqual(ranked.body.reports.map(x=>[x.rank,x.stationName,x.priceCents]),[[1,"Posto B",595],[2,"Posto A",650]]);
      assert.ok(ranked.body.reports.every(x=>!("user_id" in x)&&!("username" in x)));
      assert.equal((await call("/api/community/ranking?municipalityId=9999999","a")).status,400);
      assert.equal((await call("/api/community/prices","a","POST",{stationName:"Posto B",reference:"BR-222",municipalityId:city,priceCents:570,fuel:"diesel"})).status,201);
      assert.deepEqual((await call("/api/community/ranking?municipalityId="+city+"&fuel=diesel","a")).body.reports.map(x=>[x.stationName,x.priceCents,x.fuel]),[["Posto B",570,"diesel"]]);
      assert.equal((await call("/api/community/ranking?municipalityId="+city,"a")).body.reports[0].priceCents,595);
    });
    await t.test("rota expira; falha externa não apaga a viagem; histórico e conta podem ser excluídos",async()=>{
      await db.query("UPDATE route_drafts SET expires_at=$1 WHERE id=$2",[Date.now()-1,routeId]);
      assert.equal((await call("/api/trips","a","POST",payload())).status,404);
      assert.equal((await call("/api/trips","a")).body.trips.length,1);
      const r=await call("/api/route","b","POST",{origin,destination});
      upstreamFails=true;
      assert.equal((await call(`/api/route/${r.body.routeId}/stations`,"b","POST")).status,503);
      assert.equal((await call("/api/trips/"+routeId,"a","DELETE")).status,200);
      assert.deepEqual((await call("/api/trips","a")).body.trips,[]);
      assert.equal((await call("/api/trips","b","POST",{...payload(),routeId:r.body.routeId})).status,201);
      assert.equal((await call("/api/auth/account","b","DELETE",{currentPassword:pwd})).status,200);
      assert.equal((await db.query("SELECT count(*)::int n FROM trips")).rows[0].n,0);
    });
  }finally{await new Promise(r=>server.close(r));await db.close();}
});
