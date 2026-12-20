import "dotenv/config";
import {openDatabase} from "../server/database.js";
const db=await openDatabase();
try {console.log("Migrations do PostgreSQL/PostGIS concluídas.");} finally {await db.close();}
