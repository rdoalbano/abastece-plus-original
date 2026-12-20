import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {postgis} from "@electric-sql/pglite-postgis";
import {PGLiteSocketServer} from "@electric-sql/pglite-socket";
import {openDatabase,transaction,migrateDatabase} from "../server/database.js";
import {saveRoute} from "../server/trips.js";

test("driver pg por TCP: migrations, PostGIS, consultas parametrizadas, rollback e migrations idempotentes",async()=>{
  const engine=await PGlite.create({extensions:{postgis}});
  const socket=new PGLiteSocketServer({db:engine,port:0,host:"127.0.0.1",maxConnections:1});
  await socket.start();
  const url="postgresql://postgres@"+socket.getServerConn()+"/postgres";
  let db;
  try{
    db=await openDatabase(url);
    assert.match((await db.query("SELECT postgis_version()")).rows[0].postgis_version,/^3\./);
    const now=new Date().toISOString();
    await db.query("INSERT INTO users VALUES($1,$2,$3,$4,$5)",["u","motorista","hash","recovery",now]);
    await assert.rejects(transaction(db,async()=>{
      await db.query("INSERT INTO users VALUES($1,$2,$3,$4,$5)",["rollback","temporary","hash","recovery",now]);
      throw new Error("rollback");
    }),/rollback/);
    const routeId=await saveRoute(db,"u",{origin:{label:"A",latitude:-3.68,longitude:-39.58},destination:{label:"B",latitude:-3.68,longitude:-39.48},distance:12,duration:15,coordinates:[[-39.58,-3.68],[-39.48,-3.68]]});
    assert.equal((await db.query("SELECT id FROM route_drafts WHERE user_id=$1",["u"])).rows[0].id,routeId);
    assert.equal((await db.query("SELECT count(*) n FROM users")).rows[0].n,1);
    assert.equal((await db.query("SELECT username FROM users WHERE username=$1",["' OR 1=1 --"])).rows.length,0);
    await migrateDatabase(db);
    assert.equal((await db.query("SELECT count(*) n FROM schema_migrations")).rows[0].n,5);
    assert.equal((await db.query("SELECT count(*) n FROM users")).rows[0].n,1);
  }finally{await db?.close();await socket.stop();await engine.close();}
});
