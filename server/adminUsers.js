import {randomUUID} from "node:crypto";
import {InputError} from "./validation.js";
import {effectiveStatusSQL,effectiveState,isRestricted,readAccountHistory} from "./accountModeration.js";
import {clearRecoveryChallenges} from "./recovery.js";

const pageSize=25,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states=["active","warned","suspended","banned"];
function idOf(req){if(!uuid.test(req.params.id))throw new InputError("Identificação inválida.");return req.params.id;}
function pageOf(raw){
  if(raw===undefined)return 1;
  if(typeof raw!=="string"||!/^\d+$/.test(raw)||Number(raw)<1||Number(raw)>1000000)throw new InputError("Página inválida.");
  return Number(raw);
}
function reasonOf(body){const reason=body?.reason;if(typeof reason!=="string"||reason.trim().length<5||reason.trim().length>500||reason.includes("\0"))throw new InputError("Informe o motivo (5 a 500 caracteres).");return reason.trim();}
const columns=`u.id,u.username,u.created_at AS "createdAt",m.status,m.reason,m.suspended_until,m.updated_at,
  EXISTS(SELECT 1 FROM admin_users a WHERE a.user_id=u.id) AS "isAdmin",
  (SELECT count(*) FROM feedback_reports f WHERE f.user_id=u.id) AS "reports",
  (SELECT count(*) FROM station_price_reports p WHERE p.user_id=u.id) AS "publications",
  (SELECT count(*) FROM moderation_events e WHERE e.user_id=u.id AND e.action='warn') AS "warnings",
  EXISTS(SELECT 1 FROM recovery_contacts c WHERE c.user_id=u.id AND c.channel='email') AS "emailVerified"`;
const source="FROM users u LEFT JOIN account_moderation m ON m.user_id=u.id";
function publicRow(row,now=Date.now()){
  const {id,username,createdAt,isAdmin,reports,publications,warnings,emailVerified}=row;
  return {id,username,createdAt,isAdmin,reports:Number(reports),publications:Number(publications),warnings:Number(warnings),emailVerified,...effectiveState(row,now)};
}
async function actorValid(db,req,passwordHash){
  const row=await db.prepare("SELECT u.password_hash FROM users u JOIN admin_users a ON a.user_id=u.id JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND s.token_hash=? AND s.expires_at>?").get(req.user.id,req.sessionHash,Date.now());
  return !!row&&(!passwordHash||row.password_hash===passwordHash);
}
async function moderate(db,req,{id,action,reason,days,passwordHash}){
  return db.transaction(async()=>{
    // Deterministic row locking protects concurrent grants, revocations, and moderation.
    await db.query("SELECT id FROM users WHERE id IN ($1,$2) ORDER BY id FOR UPDATE",[req.user.id,id]);
    if(!await actorValid(db,req,passwordHash))return {status:401,error:"Sua autorização ou sessão foi alterada. Entre novamente."};
    const target=await db.prepare("SELECT id,username FROM users WHERE id=?").get(id);
    if(!target)return {status:404,error:"Conta não encontrada."};
    if(id===req.user.id||await db.prepare("SELECT user_id FROM admin_users WHERE user_id=?").get(id))return {status:409,error:"Contas administrativas são protegidas. Não é possível aplicar punições a administradores."};
    const now=Date.now(),current=effectiveState(await db.prepare("SELECT * FROM account_moderation WHERE user_id=?").get(id),now);
    if(action==="delete"){
      if(req.body?.confirmation!==target.username)return {status:400,error:"Digite exatamente o nome de usuário para confirmar a exclusão."};
      await db.prepare("INSERT INTO moderation_deletions(id,target_id,actor_id,reason,created_at) VALUES(?,?,?,?,?)").run(randomUUID(),id,req.user.id,reason,now);
      await db.prepare("DELETE FROM users WHERE id=?").run(id);
      return {status:200,body:{ok:true,deleted:true}};
    }
    if(action==="warn"&&isRestricted(current.status))return {status:409,error:"Encerre a restrição antes de aplicar uma advertência."};
    if(action==="restore"&&current.status==="active")return {status:409,error:"A conta já está ativa."};
    if(action==="suspend"&&current.status==="banned")return {status:409,error:"Desbane a conta antes de aplicar uma suspensão."};
    if(action==="ban"&&current.status==="banned")return {status:409,error:"A conta já está banida."};
    const status={warn:"warned",suspend:"suspended",ban:"banned",restore:"active"}[action];
    const until=action==="suspend"?now+days*86400000:null;
    await db.query(`INSERT INTO account_moderation(user_id,status,reason,suspended_until,updated_at) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(user_id) DO UPDATE SET status=excluded.status,reason=excluded.reason,suspended_until=excluded.suspended_until,updated_at=excluded.updated_at`,[id,status,reason,until,now]);
    await db.prepare("INSERT INTO moderation_events(id,user_id,actor_id,action,reason,suspended_until,created_at) VALUES(?,?,?,?,?,?,?)").run(randomUUID(),id,req.user.id,action,reason,until,now);
    if(action==="suspend"||action==="ban"||action==="restore"){
      await db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      await clearRecoveryChallenges(db,id);
    }
    return {status:200,body:{ok:true,status,suspendedUntil:until}};
  });
}
export function setupAdminUsers(app,db,{writer,verifyCurrent}){
  app.get("/api/admin/users",async(req,res)=>{
    const now=Date.now(),page=pageOf(req.query.page),status=req.query.status,search=req.query.search;
    if(status!==undefined&&status!==""&&!states.includes(status))throw new InputError("Estado de conta inválido.");
    if(search!==undefined&&(typeof search!=="string"||search.length>100||search.includes("\0")))throw new InputError("Busca inválida.");
    const effective=effectiveStatusSQL("m","$1");
    const params=[now],where=[`${effective} IS NOT NULL`];
    if(status){params.push(status);where.push(effective+"=$"+params.length);}
    if(search?.trim()){
      params.push(search.trim().toLowerCase());
      where.push(`(strpos(lower(u.username),$${params.length})>0 OR strpos(lower(u.id),$${params.length})>0)`);
    }
    const filter=" WHERE "+where.join(" AND ");
    const {rows:[summary]}=await db.query(`SELECT count(*) AS total,
      count(*) FILTER(WHERE ${effective}='active') AS active,count(*) FILTER(WHERE ${effective}='warned') AS warned,
      count(*) FILTER(WHERE ${effective}='suspended') AS suspended,count(*) FILTER(WHERE ${effective}='banned') AS banned ${source}`,[now]);
    const {rows:[{total}]}=await db.query("SELECT count(*) AS total "+source+filter,params);
    const {rows}=await db.query("SELECT "+columns+" "+source+filter+" ORDER BY u.created_at DESC,u.id DESC LIMIT $"+(params.length+1)+" OFFSET $"+(params.length+2),[...params,pageSize,(page-1)*pageSize]);
    res.json({summary,items:rows.map(r=>publicRow(r,now)),total:Number(total),page,pageSize});
  });
  app.get("/api/admin/users/deletions",async(req,res)=>{
    const page=pageOf(req.query.page),{total}=await db.prepare("SELECT count(*) AS total FROM moderation_deletions").get();
    const items=await db.prepare('SELECT d.id,d.target_id AS "targetId",d.reason,d.created_at AS "createdAt",u.username AS operator FROM moderation_deletions d LEFT JOIN users u ON u.id=d.actor_id ORDER BY d.created_at DESC,d.id DESC LIMIT ? OFFSET ?').all(pageSize,(page-1)*pageSize);
    res.json({items,total:Number(total),page,pageSize});
  });
  app.get("/api/admin/users/:id",async(req,res)=>{
    const id=idOf(req),row=await db.prepare("SELECT "+columns+" "+source+" WHERE u.id=?").get(id);
    if(!row)return res.status(404).json({error:"Conta não encontrada."});
    res.json({user:publicRow(row),...await readAccountHistory(db,id,{admin:true})});
  });
  app.post("/api/admin/users/:id/moderation",writer,async(req,res)=>{
    const id=idOf(req),action=req.body?.action,reason=reasonOf(req.body);
    if(!["warn","suspend","ban","restore"].includes(action))throw new InputError("Ação de moderação inválida.");
    const days=req.body?.days;
    if(action==="suspend"&&(!Number.isInteger(days)||days<1||days>365))throw new InputError("A suspensão deve durar de 1 a 365 dias.");
    const outcome=await moderate(db,req,{id,action,reason,days});
    res.status(outcome.status).json(outcome.body??{error:outcome.error});
  });
  app.delete("/api/admin/users/:id",writer,async(req,res)=>{
    const id=idOf(req),reason=reasonOf(req.body);
    if(id===req.user.id)return res.status(409).json({error:"A conta administrativa é protegida."});
    const operator=await verifyCurrent(req,res);
    if(!operator)return;
    const outcome=await moderate(db,req,{id,action:"delete",reason,passwordHash:operator.password_hash});
    res.status(outcome.status).json(outcome.body??{error:outcome.error});
  });
}
