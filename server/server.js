import "dotenv/config";
import { createApp } from "./app.js";
const port=Number(process.env.PORT||3001);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error("PORT inválida.");
const {app,db}=await createApp();
const server=app.listen(port,process.env.HOST||"127.0.0.1",()=>console.log(`Abastece+ — servidor disponível na porta ${port}.`));
const cleanup=setInterval(async()=>{
  const now=Date.now();
  try {
    await db.query("DELETE FROM route_drafts WHERE expires_at <= $1",[now]);
    await db.query("DELETE FROM recovery_challenges WHERE expires_at <= $1",[now]);
    await db.query("DELETE FROM recovery_limits WHERE expires_at <= $1",[now]);
  } catch { console.error("Limpeza de registros temporários falhou."); }
},15*60000);cleanup.unref();
function shutdown(){clearInterval(cleanup);server.close(async()=>{await db.close();process.exit(0);});server.closeIdleConnections();}
process.once("SIGINT",shutdown);
process.once("SIGTERM",shutdown);
