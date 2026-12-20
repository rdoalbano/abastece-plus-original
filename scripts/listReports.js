import "dotenv/config";
import pg from "pg";
const db=new pg.Client({connectionString:process.env.DATABASE_URL});
if(!process.env.DATABASE_URL)throw new Error("Configure DATABASE_URL.");
try{
  await db.connect();
  const {rows}=await db.query('SELECT id,category,title,description,created_at AS "createdAt" FROM feedback_reports ORDER BY created_at DESC,id DESC');
  if(process.argv.includes("--json"))console.log(JSON.stringify(rows,null,2));
  else{
    console.log(`Abastece+ · ${rows.length} report(s) recebido(s)`);
    for(const r of rows)console.log(`[${r.category==="bug"?"BUG":"SUGESTÃO"}] ${r.title}\nID: ${r.id} | ${new Date(r.createdAt).toLocaleString("pt-BR")}\n${r.description}\n${"─".repeat(55)}`);
  }
}finally{await db.end();}
