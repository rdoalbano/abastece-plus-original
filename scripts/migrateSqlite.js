import "dotenv/config";
import {DatabaseSync} from "node:sqlite";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {openDatabase} from "../server/database.js";

/** Copy a consistent legacy snapshot into an EMPTY PostgreSQL database. Never copy sessions. */
const tables={
  users:["id","username","password_hash","recovery_hash","created_at"],
  user_preferences:["user_id","settings","updated_at","revision"],
  fuel_records:["user_id","id","date","created_at","vehicle","fuel","amount","price_per_liter","liters","odometer","full_tank"],
  station_price_reports:["id","user_id","municipality_id","station_name","station_key","reference","reference_key","price_cents","created_at","updated_at"],
  feedback_reports:["id","user_id","request_id","category","title","description","created_at"],
};
export async function migrateLegacySqlite(db,filename){
  if(!existsSync(filename))throw new Error("Banco SQLite não encontrado.");
  const source=new DatabaseSync(filename,{readOnly:true});
  try{
    source.exec("BEGIN");
    if(source.prepare("PRAGMA quick_check").get().quick_check!=="ok")throw new Error("Banco SQLite com inconsistências; restaure um backup antes de migrar.");
    const v=source.prepare("PRAGMA user_version").get().user_version;
    if(v<1||v>3)throw new Error("Versão SQLite não suportada: use a versão 1.0 a 1.3.");
    const counts={};
    await db.transaction(async()=>{
      await db.exec("LOCK TABLE users,user_preferences,fuel_records,station_price_reports,feedback_reports,sessions,trips,route_drafts IN ACCESS EXCLUSIVE MODE");
      for(const table of Object.keys(tables)){
        const existing=(await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
        if(existing!==0)throw new Error("O PostgreSQL de destino já contém dados. A migração não sobrescreve registros.");
      }
      for(const [table,cols] of Object.entries(tables)){
        if(!source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)){
          if(table==="station_price_reports"&&v<2||table==="feedback_reports"&&v<3){counts[table]=0;continue;}
          throw new Error("Tabela SQLite esperada não encontrada: "+table);
        }
        const available=new Set(source.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name));
        if(cols.some(c=>!available.has(c)&&!(table==="user_preferences"&&c==="revision")))throw new Error("Esquema SQLite incompatível: "+table);
        const selectCols=cols.map(c=>available.has(c)?c:"1 AS revision");
        const stmt=source.prepare(`SELECT ${selectCols.join(",")} FROM ${table}`);
        const insert=`INSERT INTO ${table}(${cols.join(",")}) VALUES(${cols.map((_,i)=>"$"+(i+1)).join(",")})`;
        let n=0;
        for(const row of stmt.iterate()){await db.query(insert,cols.map(c=>row[c]));n++;}
        const actual=(await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
        if(actual!==n)throw new Error("Falha de conferência de registros.");
        counts[table]=n;
      }
    });
    source.exec("COMMIT");
    return counts;
  }catch(error){try{source.exec("ROLLBACK");}catch{/* read-only transaction already closed */}throw error;}finally{source.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.dirname,"migrateSqlite.js")){
  const filename=resolve(process.argv[2]||"data/abastece.sqlite");
  const db=await openDatabase();
  try{console.table(await migrateLegacySqlite(db,filename));console.log("Migração concluída. Entre novamente com as contas existentes.");}
  catch(error){console.error("Migração cancelada:",error.code||error.message);process.exitCode=1;}
  finally{await db.close();}
}
