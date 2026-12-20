import "dotenv/config";
import {existsSync,mkdirSync,chmodSync,rmSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {spawnSync} from "node:child_process";
if(!process.env.DATABASE_URL)throw new Error("Configure DATABASE_URL.");
const target=resolve(process.argv[2]||`backups/abastece-${new Date().toISOString().replace(/[:.]/g,"-")}.dump`);
if(existsSync(target))throw new Error("Escolha um destino novo para o backup.");
mkdirSync(dirname(target),{recursive:true,mode:0o700});
const oldMask=process.umask(0o077);
try{
  const result=spawnSync("pg_dump",["--format=custom","--no-owner","--no-acl","--file",target],{env:{...process.env,PGDATABASE:process.env.DATABASE_URL},stdio:["ignore","ignore","inherit"]});
  if(result.error||result.status!==0){rmSync(target,{force:true});throw new Error("Backup falhou. Instale pg_dump compatível com a versão PostgreSQL ou use o comando Docker no README.");}
  if(process.platform!=="win32")chmodSync(target,0o600);
  console.log("Backup criado:",target);
}finally{process.umask(oldMask);}
