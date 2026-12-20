import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { cleanPreferences } from "./validation.js";

const {Pool, types}=pg;
types.setTypeParser(20, value=>Number(value));
const scope=new AsyncLocalStorage();
const migrations=["001_core.sql","002_trips.sql","003_admin.sql","004_recovery.sql","005_moderation.sql"];

// The same repository API is used with a PostgreSQL pool and the embedded
// PostgreSQL test engine. All parameters are bound, never interpolated.
export function databaseAdapter(adapter) {
  const db={
    async query(sql,params=[]){return (scope.getStore()?.db===db?scope.getStore().client:adapter).query(sql,params);},
    async exec(sql){return (scope.getStore()?.db===db?scope.getStore().client:adapter).exec(sql);},
    prepare(sql){
      let n=0; const statement=sql.replace(/\?/g,()=>'$'+(++n));
      return {
        async get(...params){return (await db.query(statement,params)).rows[0];},
        async all(...params){return (await db.query(statement,params)).rows;},
        async run(...params){const r=await db.query(statement,params);return {changes:r.rowCount??r.affectedRows??0};},
      };
    },
    close:()=>adapter.close(),
    async transaction(fn){
      if(scope.getStore()?.db===db)return fn();
      return adapter.transaction(client=>scope.run({db,client},fn));
    },
  };
  return db;
}
export async function migrateDatabase(db) {
  await db.transaction(async()=>{
    await db.query("SELECT pg_advisory_xact_lock(761340271)");
    await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    for(const name of migrations){
      if((await db.query("SELECT version FROM schema_migrations WHERE version=$1",[name])).rows.length)continue;
      await db.exec(await readFile(new URL("./migrations/"+name,import.meta.url),"utf8"));
      await db.query("INSERT INTO schema_migrations(version) VALUES($1)",[name]);
    }
  });
}
export async function openDatabase(connectionString=process.env.DATABASE_URL) {
  if(!connectionString)throw new Error("Configure DATABASE_URL no .env e inicie o PostgreSQL.");
  const pool=new Pool({connectionString,max:10,connectionTimeoutMillis:5000,statement_timeout:15000,idleTimeoutMillis:30000});
  pool.on("error",()=>console.error("Conexão PostgreSQL inativa interrompida."));
  const db=databaseAdapter({
    query:(sql,p)=>pool.query(sql,p),
    exec:sql=>pool.query(sql),
    close:()=>pool.end(),
    async transaction(fn){
      const client=await pool.connect();
      try{
        await client.query("BEGIN");
        const result=await fn({query:(sql,p)=>client.query(sql,p),exec:sql=>client.query(sql)});
        await client.query("COMMIT");return result;
      }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
    },
  });
  try{await migrateDatabase(db);return db;}catch(error){await db.close();throw error;}
}
// Serialize all changes to a given user's data across backend connections.
export async function transaction(db,fn,userId) {
  return db.transaction(async()=>{
    if(userId)await db.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[userId]);
    return fn();
  });
}
export async function readData(db,userId,{includeLegacy=false}={}) {
  const row=await db.prepare("SELECT settings,revision FROM user_preferences WHERE user_id=?").get(userId);
  const history=(await db.prepare("SELECT id,date,created_at,vehicle,fuel,amount,price_per_liter,liters,odometer,full_tank FROM fuel_records WHERE user_id=? ORDER BY date DESC, created_at DESC").all(userId)).map(r=>({
    id:r.id,date:r.date,createdAt:r.created_at,vehicle:r.vehicle?JSON.parse(r.vehicle):null,fuel:r.fuel,amount:r.amount,pricePerLiter:r.price_per_liter,liters:r.liters,odometer:r.odometer,fullTank:Boolean(r.full_tank)
  }));
  const settings=row?JSON.parse(row.settings):null;
  if(includeLegacy)return {preferences:settings,preferencesRevision:row?.revision??0,history};
  const legacyBreaks=history.filter(r=>!["gasolina","diesel"].includes(r.fuel)&&r.vehicle).map(r=>({vehicle:{id:r.vehicle.id},date:r.date,createdAt:r.createdAt,liters:0,odometer:null}));
  return {preferences:settings?cleanPreferences(settings):null,preferencesRevision:row?.revision??0,history:history.filter(r=>["gasolina","diesel"].includes(r.fuel)),...(legacyBreaks.length?{legacyBreaks}:{})};
}
export async function writePreferences(db,userId,settings) {
  await db.prepare("INSERT INTO user_preferences(user_id,settings,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings,updated_at=excluded.updated_at,revision=user_preferences.revision+1").run(userId,JSON.stringify(settings),new Date().toISOString());
}
export async function insertRecord(db,userId,r) {
  await db.prepare("INSERT INTO fuel_records(user_id,id,date,created_at,vehicle,fuel,amount,price_per_liter,liters,odometer,full_tank) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(userId,r.id,r.date,r.createdAt,r.vehicle?JSON.stringify(r.vehicle):null,r.fuel,r.amount,r.pricePerLiter,r.liters,r.odometer,Number(r.fullTank));
}
