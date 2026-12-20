import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cleanPreferences } from "./validation.js";

export function openDatabase(filename=resolve("data/abastece.sqlite")) {
  if(filename!==":memory:") mkdirSync(dirname(resolve(filename)),{recursive:true,mode:0o700});
  const db=new DatabaseSync(filename);
  if(filename!==":memory:" && process.platform!=="win32") chmodSync(filename,0o600);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  const version=db.prepare("PRAGMA user_version").get().user_version;
  if(version>3) {db.close();throw new Error("Banco criado por uma versão mais recente do Abastece+.");}
  if(version===0) {
    db.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
        recovery_hash TEXT NOT NULL, created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        settings TEXT NOT NULL CHECK(json_valid(settings)), updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
      ) STRICT;
      CREATE TABLE IF NOT EXISTS fuel_records (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL,
        date TEXT NOT NULL, created_at TEXT NOT NULL, vehicle TEXT CHECK(vehicle IS NULL OR json_valid(vehicle)),
        fuel TEXT NOT NULL CHECK(fuel IN ('gasolina','etanol','diesel')),
        amount REAL NOT NULL CHECK(amount>0), price_per_liter REAL NOT NULL CHECK(price_per_liter>0),
        liters REAL NOT NULL CHECK(liters>0), odometer INTEGER CHECK(odometer>=0),
        full_tank INTEGER NOT NULL CHECK(full_tank IN (0,1)),
        PRIMARY KEY(user_id,id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS fuel_records_user_date ON fuel_records(user_id,date DESC,created_at DESC);
      PRAGMA user_version=1;
      COMMIT;
    `);
  }
  if(version<2) {
    db.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS station_price_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        municipality_id INTEGER NOT NULL,
        station_name TEXT NOT NULL CHECK(length(station_name) BETWEEN 2 AND 100),
        station_key TEXT NOT NULL,
        reference TEXT NOT NULL CHECK(length(reference)<=100),
        reference_key TEXT NOT NULL,
        price_cents INTEGER NOT NULL CHECK(price_cents BETWEEN 100 AND 3000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id,municipality_id,station_key,reference_key)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS station_reports_municipality_recent ON station_price_reports(municipality_id,updated_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS station_reports_municipality_price ON station_price_reports(municipality_id,price_cents,updated_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS station_reports_user ON station_price_reports(user_id);
      PRAGMA user_version=2;
      COMMIT;
    `);
  }
  if(version<3) {
    db.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('bug','suggestion')),
        title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 120),
        description TEXT NOT NULL CHECK(length(description) BETWEEN 10 AND 2000),
        created_at TEXT NOT NULL,
        UNIQUE(user_id,request_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS feedback_reports_user_date ON feedback_reports(user_id,created_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS feedback_reports_date ON feedback_reports(created_at DESC,id DESC);
      PRAGMA user_version=3;
      COMMIT;
    `);
  }
  return db;
}

export function transaction(db,fn) {
  db.exec("BEGIN IMMEDIATE");
  try {const result=fn();db.exec("COMMIT");return result;}
  catch(error){db.exec("ROLLBACK");throw error;}
}
export function readData(db,userId,{includeLegacy=false}={}) {
  const row=db.prepare("SELECT settings,revision FROM user_preferences WHERE user_id=?").get(userId);
  const history=db.prepare("SELECT id,date,created_at,vehicle,fuel,amount,price_per_liter,liters,odometer,full_tank FROM fuel_records WHERE user_id=? ORDER BY date DESC, created_at DESC").all(userId).map(r=>({
    id:r.id,date:r.date,createdAt:r.created_at,vehicle:r.vehicle?JSON.parse(r.vehicle):null,fuel:r.fuel,amount:r.amount,pricePerLiter:r.price_per_liter,liters:r.liters,odometer:r.odometer,fullTank:Boolean(r.full_tank)
  }));
  const settings=row?JSON.parse(row.settings):null;
  if(includeLegacy)return {preferences:settings,preferencesRevision:row?.revision??0,history};
  // Old fuel records are retained in backups/exports only. Their positions still
  // interrupt real-consumption intervals, so an old fill cannot inflate km/L.
  const legacyBreaks=history.filter(r=>!["gasolina","diesel"].includes(r.fuel)&&r.vehicle).map(r=>({vehicle:{id:r.vehicle.id},date:r.date,createdAt:r.createdAt,liters:0,odometer:null}));
  return {preferences:settings?cleanPreferences(settings):null,preferencesRevision:row?.revision??0,history:history.filter(r=>["gasolina","diesel"].includes(r.fuel)),...(legacyBreaks.length?{legacyBreaks}:{})};
}
export function writePreferences(db,userId,settings) {
  db.prepare("INSERT INTO user_preferences(user_id,settings,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings,updated_at=excluded.updated_at,revision=user_preferences.revision+1").run(userId,JSON.stringify(settings),new Date().toISOString());
}
export function insertRecord(db,userId,r) {
  db.prepare("INSERT INTO fuel_records(user_id,id,date,created_at,vehicle,fuel,amount,price_per_liter,liters,odometer,full_tank) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(userId,r.id,r.date,r.createdAt,r.vehicle?JSON.stringify(r.vehicle):null,r.fuel,r.amount,r.pricePerLiter,r.liters,r.odometer,Number(r.fullTank));
}
