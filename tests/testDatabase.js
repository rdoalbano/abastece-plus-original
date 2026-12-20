import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { databaseAdapter, migrateDatabase } from "../server/database.js";
import { createApp } from "../server/app.js";

export async function openTestDatabase(filename=":memory:") {
  const pg=new PGlite({dataDir:filename===":memory:"?undefined:filename+"-pg",extensions:{postgis}});
  const db=databaseAdapter({
    query:(sql,p)=>pg.query(sql,p),
    exec:sql=>pg.exec(sql),
    transaction:fn=>pg.transaction(tx=>fn({query:(sql,p)=>tx.query(sql,p),exec:sql=>tx.exec(sql)})),
    close:()=>pg.close(),
  });
  await migrateDatabase(db);
  return db;
}
export async function createTestApp(options={}){
  const {databasePath, ...rest}=options;
  const db=await openTestDatabase(databasePath);
  try{return await createApp({...rest,db});}catch(error){await db.close();throw error;}
}
