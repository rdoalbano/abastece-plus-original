import "dotenv/config";
import {openDatabase} from "../server/database.js";
import {setAdmin} from "../server/admin.js";
import {InputError} from "../server/validation.js";
const [action,rawUsername,...rest] = process.argv.slice(2);
if (!["grant","revoke"].includes(action)||!rawUsername||rest.length) {
  console.error("Uso: npm run admin:grant -- usuario | npm run admin:revoke -- usuario");
  process.exitCode=1;
} else {
  let db;
  try {
    db=await openDatabase();
    const username=rawUsername.trim().toLowerCase();
    const changed=await setAdmin(db,username,action==="grant");
    console.log(changed
      ? `Permissão administrativa ${action==="grant"?"concedida":"revogada"} para ${username}. Sessões anteriores encerradas.`
      : `Nenhuma alteração necessária para ${username}.`);
  } catch (error) {
    console.error(error instanceof InputError?error.message:"Não foi possível alterar a permissão. Verifique DATABASE_URL e o PostgreSQL.");
    process.exitCode=1;
  } finally {await db?.close();}
}
