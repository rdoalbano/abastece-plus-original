import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openDatabase as openLegacy} from "../server/legacySqlite.js";
import {migrateLegacySqlite} from "../scripts/migrateSqlite.js";
import {openTestDatabase} from "./testDatabase.js";

test("migração SQLite para PostgreSQL preserva hashes e dados, descarta sessões e impede sobrescrita",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"abastece-migrate-"));mkdirSync(join(dir,"legacy"));
  const name=join(dir,"legacy","old.sqlite"),old=openLegacy(name);
  const now=new Date().toISOString();
  try{
    old.prepare("INSERT INTO users VALUES(?,?,?,?,?)").run("old","motorista","hash-antigo","recovery-antigo",now);
    old.prepare("INSERT INTO sessions VALUES(?,?,?)").run("token","old",Date.now()+100000);
    old.prepare("INSERT INTO user_preferences VALUES(?,?,?,?)").run("old",'{"state":"ce"}',now,3);
    old.prepare("INSERT INTO fuel_records VALUES(?,?,?,?,?,?,?,?,?,?,?)").run("old","r","2026-12-01",now,null,"gasolina",60,6,10,null,0);
    old.prepare("INSERT INTO station_price_reports VALUES(?,?,?,?,?,?,?,?,?,?)").run("p","old",2306306,"Posto Teste","posto teste","Centro","centro",619,now,now);
    old.prepare("INSERT INTO feedback_reports VALUES(?,?,?,?,?,?,?)").run("f","old","req","bug","Erro no mapa","O mapa não apareceu.",now);
  }finally{old.close();}
  const db=await openTestDatabase();
  try{
    const counts=await migrateLegacySqlite(db,name);
    assert.deepEqual(counts,{users:1,user_preferences:1,fuel_records:1,station_price_reports:1,feedback_reports:1});
    assert.equal((await db.query("SELECT password_hash FROM users")).rows[0].password_hash,"hash-antigo");
    assert.equal((await db.query("SELECT count(*)::int n FROM sessions")).rows[0].n,0);
    assert.equal((await db.query("SELECT revision FROM user_preferences")).rows[0].revision,3);
    assert.equal((await db.query("SELECT liters FROM fuel_records")).rows[0].liters,10);
    await assert.rejects(migrateLegacySqlite(db,name),/já contém dados/);
  }finally{await db.close();rmSync(dir,{recursive:true,force:true});}
});
