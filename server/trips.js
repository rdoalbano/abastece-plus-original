import { randomUUID } from "node:crypto";
import { InputError, cleanVehicle } from "./validation.js";
import { getCompatibleFuels } from "../src/utils/fuelCompatibility.js";
import { transaction } from "./database.js";
import { limiter } from "./auth.js";

const TTL=60*60*1000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Strip control characters before persisting/displaying external labels.
// eslint-disable-next-line no-control-regex
const label=p=>typeof p.label==="string"&&p.label.trim()?p.label.trim().replace(/[\u0000-\u001f\u007f]/g," ").slice(0,250):`${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;
const finite=(n,min,max)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
const fail=m=>{throw new InputError(m);};
const notFound=()=>Object.assign(new Error("Rota expirada ou não encontrada. Calcule-a novamente."),{status:404});
const LIMIT=10000;
export async function saveRoute(db,userId,{origin,destination,distance,duration,coordinates}){
  const id=randomUUID();
  await transaction(db,async()=>{
    await db.query("DELETE FROM route_drafts WHERE expires_at <= $1",[Date.now()]);
    await db.query("DELETE FROM route_drafts WHERE user_id=$1",[userId]);
    await db.query(`INSERT INTO route_drafts(user_id,id,origin,destination,distance,duration,path,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_GeomFromGeoJSON($7),4326),$8)`,
    [userId,id,label(origin),label(destination),distance,duration,JSON.stringify({type:"LineString",coordinates:coordinates.map(c=>c.slice(0,2))}),Date.now()+TTL]);
  },userId);
  return id;
}
function publicTrip(r){
  return {id:r.id,origin:r.origin,destination:r.destination,distance:r.distance,duration:r.duration,roundTrip:r.round_trip,
    vehicle:r.vehicle?JSON.parse(r.vehicle):null,fuel:r.fuel,consumption:r.consumption,fuelPrice:r.fuel_price,liters:r.liters,cost:r.cost,
    createdAt:r.created_at,updatedAt:r.updated_at};
}
export async function exportTrips(db,id){
  return (await db.query("SELECT * FROM trips WHERE user_id=$1 ORDER BY updated_at DESC,id DESC",[id])).rows.map(publicTrip);
}
async function saveTrip(db,userId,body){
  if(!body||!UUID.test(body.routeId??"")||typeof body.roundTrip!=="boolean")fail("Selecione uma rota calculada e o tipo de viagem.");
  const vehicle=cleanVehicle(body.vehicle);
  const fuel=body.fuel??null, consumption=body.consumption??null, price=body.fuelPrice??null;
  if(fuel!==null&&(!["gasolina","diesel"].includes(fuel)||vehicle&&!getCompatibleFuels(vehicle).includes(fuel)))fail("Combustível incompatível.");
  if(consumption!==null&&(!vehicle||!fuel||!finite(consumption,1,100)))fail("Consumo rodoviário inválido.");
  if(price!==null&&(!fuel||!finite(price,0.01,100)))fail("Preço inválido.");
  return transaction(db,async()=>{
    const draft=(await db.query("SELECT * FROM route_drafts WHERE id=$1 AND user_id=$2 AND expires_at>$3",[body.routeId,userId,Date.now()])).rows[0];
    if(!draft)throw notFound();
    const existing=(await db.query("SELECT id FROM trips WHERE id=$1 AND user_id=$2",[draft.id,userId])).rows[0];
    if(!existing&&(await db.query("SELECT count(*)::int n FROM trips WHERE user_id=$1",[userId])).rows[0].n>=LIMIT)fail("Limite de viagens atingido. Exclua uma viagem antiga.");
    const distance=draft.distance*(body.roundTrip?2:1),duration=draft.duration*(body.roundTrip?2:1);
    const liters=consumption===null?null:distance/consumption,cost=liters===null||price===null?null:liters*price;
    const now=new Date().toISOString();
    const result=await db.query(`INSERT INTO trips(id,user_id,origin,destination,distance,duration,round_trip,vehicle,fuel,consumption,fuel_price,liters,cost,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14)
      ON CONFLICT(id) DO UPDATE SET distance=excluded.distance,duration=excluded.duration,round_trip=excluded.round_trip,
      vehicle=excluded.vehicle,fuel=excluded.fuel,consumption=excluded.consumption,fuel_price=excluded.fuel_price,liters=excluded.liters,cost=excluded.cost,updated_at=excluded.updated_at
      WHERE trips.user_id=excluded.user_id RETURNING *`,
      [draft.id,userId,draft.origin,draft.destination,distance,duration,body.roundTrip,vehicle?JSON.stringify(vehicle):null,fuel,consumption,price,liters,cost,now]);
    return {trip:publicTrip(result.rows[0]),created:!existing};
  },userId);
}
export function buildOverpassQuery(coordinates){
  if(!Array.isArray(coordinates)||coordinates.length<2||coordinates.length>1200)fail("Rota muito extensa para a busca de postos. Divida a viagem em trechos menores.");
  const parts=[];
  for(let i=0;i<coordinates.length-1;i+=149){
    const segment=coordinates.slice(i,i+150).map(([lon,lat])=> {
      if(!finite(lat,-90,90)||!finite(lon,-180,180))fail("Rota inválida.");
      return lat.toFixed(5)+","+lon.toFixed(5);
    }).join(",");
    parts.push(`nwr["amenity"="fuel"](around:2200,${segment});`);
  }
  return `[out:json][timeout:15];(${parts.join("")});out center 1501;`;
}
export function parseOsmStations(data){
  if(data?.remark||!Array.isArray(data?.elements))throw new Error("Resposta incompleta do mapa de postos.");
  const seen=new Set(),result=[];
  // eslint-disable-next-line no-control-regex
  const plain=v=>typeof v==="string"?v.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,160):"";
  for(const e of data.elements.slice(0,1500)){
    if(!["node","way","relation"].includes(e?.type)||!Number.isSafeInteger(e.id)||e.tags?.amenity!=="fuel")continue;
    const lat=e.lat??e.center?.lat,lon=e.lon??e.center?.lon;
    if(!finite(lat,-90,90)||!finite(lon,-180,180))continue;
    const id=e.type+"/"+e.id;
    if(seen.has(id))continue;
    seen.add(id);
    const tags=e.tags;
    const name=plain(tags.name)||plain(tags.brand)||"Posto sem nome cadastrado";
    const address=[plain(tags["addr:street"]),plain(tags["addr:housenumber"]),plain(tags["addr:city"])].filter(Boolean).join(", ");
    result.push({id,name,address,latitude:lat,longitude:lon});
  }
  return {stations:result,truncated:data.elements.length>1500};
}
async function findStations(db,userId,routeId,fetchImpl,endpoint){
  const draft=(await db.query(`SELECT id,ST_AsGeoJSON(ST_Simplify(path,0.001)) AS simplified
      FROM route_drafts WHERE user_id=$1 AND id=$2 AND expires_at>$3`,[userId,routeId,Date.now()])).rows[0];
  if(!draft)throw notFound();
  const cached=(await db.query("SELECT results FROM route_station_searches WHERE route_id=$1 AND fetched_at>$2",[routeId,Date.now()-30*60000])).rows[0];
  if(cached)return cached.results;
  const query=buildOverpassQuery(JSON.parse(draft.simplified).coordinates);
  let osm;
  try{
    const response=await fetchImpl(endpoint,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json","User-Agent":"AbastecePlus/2.0 (route fuel search)"},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(18000),redirect:"error"});
    if(!response.ok)throw new Error("upstream");
    osm=parseOsmStations(await response.json());
  }catch{throw Object.assign(new Error("Serviço de localização dos postos indisponível. Tente novamente mais tarde."),{status:503});}
  return transaction(db,async()=>{
    // Confirm same private route after the network request completes.
    const found=(await db.query("SELECT id FROM route_drafts WHERE id=$1 AND user_id=$2 AND expires_at>$3 FOR UPDATE",[routeId,userId,Date.now()])).rows[0];
    if(!found)throw notFound();
    const {rows}=await db.query(`
      WITH candidates AS (
        SELECT s.*,ST_SetSRID(ST_MakePoint(s.longitude,s.latitude),4326) AS point
        FROM jsonb_to_recordset($1::jsonb) AS s(id text,name text,address text,latitude float8,longitude float8)
      )
      SELECT c.id,c.name,c.address,c.latitude,c.longitude,
        ST_Distance(r.path::geography,c.point::geography)/1000 AS "distanceFromRoute",
        ST_LineLocatePoint(r.path,c.point)*r.distance AS "kmAlongRoute"
      FROM candidates c CROSS JOIN route_drafts r
      WHERE r.id=$2 AND r.user_id=$3 AND ST_DWithin(r.path::geography,c.point::geography,2000)
      ORDER BY "kmAlongRoute","distanceFromRoute",c.id LIMIT 301
    `,[JSON.stringify(osm.stations),routeId,userId]);
    const results={stations:rows.slice(0,300),radiusKm:2,truncated:osm.truncated||rows.length>300,source:"OpenStreetMap / Overpass"};
    await db.query("INSERT INTO route_station_searches(route_id,fetched_at,results) VALUES($1,$2,$3::jsonb) ON CONFLICT(route_id) DO UPDATE SET fetched_at=excluded.fetched_at,results=excluded.results",[routeId,Date.now(),JSON.stringify(results)]);
    return results;
  },userId);
}
export function setupTrips(app,db,{fetchImpl,env}){
  const writer=limiter({windowMs:60000,max:30,key:r=>r.user.id});
  const searchLimiter=limiter({windowMs:60000,max:3,key:r=>r.user.id});
  const searchGlobal=limiter({windowMs:60000,max:20,key:()=>"global"});
  const pending=new Map();
  const endpoint=env.OVERPASS_URL||"https://overpass-api.de/api/interpreter";
  app.get("/api/trips",async(req,res)=>{
    const page=Number(req.query.page??1),size=20;
    if(!Number.isInteger(page)||page<1||page>500)fail("Página inválida.");
    const rows=(await db.query("SELECT * FROM trips WHERE user_id=$1 ORDER BY updated_at DESC,id DESC LIMIT $2 OFFSET $3",[req.user.id,size+1,(page-1)*size])).rows;
    res.json({trips:rows.slice(0,size).map(publicTrip),page,hasMore:rows.length>size});
  });
  app.post("/api/trips",writer,async(req,res)=>{
    const result=await saveTrip(db,req.user.id,req.body);res.status(result.created?201:200).json(result);
  });
  app.delete("/api/trips/:id",writer,async(req,res)=>{
    if(!UUID.test(req.params.id))return res.status(404).json({error:"Viagem não encontrada."});
    const result=await transaction(db,()=>db.query("DELETE FROM trips WHERE user_id=$1 AND id=$2",[req.user.id,req.params.id]),req.user.id);
    if(!(result.rowCount??result.affectedRows))return res.status(404).json({error:"Viagem não encontrada."});
    res.json({ok:true});
  });
  app.post("/api/route/:id/stations",searchLimiter,searchGlobal,async(req,res)=>{
    if(!UUID.test(req.params.id))throw notFound();
    const key=req.user.id+":"+req.params.id;
    if(pending.size>=8&&!pending.has(key))return res.status(503).json({error:"Busca de postos ocupada. Tente novamente."});
    if(!pending.has(key))pending.set(key,findStations(db,req.user.id,req.params.id,fetchImpl,endpoint).finally(()=>pending.delete(key)));
    res.json(await pending.get(key));
  });
}
