import {createHmac,randomInt,randomUUID,timingSafeEqual} from "node:crypto";
import {InputError} from "./validation.js";
import {transaction} from "./database.js";
import {recoveryDelivery} from "./recoveryDelivery.js";

const TTL=10*60000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const generic="Se o contato estiver verificado em uma conta, enviaremos um código. Confira sua caixa de entrada ou mensagens.";
const invalid="Código inválido ou expirado. Solicite um novo código.";
class SendLimit extends Error {}
function inputContact(body) {
  const {channel,destination}=body??{};
  if(typeof destination!=="string"||destination.length>254)throw new InputError("Informe um contato válido.");
  if(channel==="email") {
    const value=destination.trim().toLowerCase();
    const [local,domain,...rest]=value.split("@");
    if(rest.length||!local||local.length>64||!domain||!(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local))||local.startsWith(".")||local.endsWith(".")||local.includes("..")||!(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)))throw new InputError("Informe um e-mail válido.");
    return {channel,destination:value};
  }
  if(channel==="sms") {
    // Launch scope: Brazilian mobile numbers only (reduces international SMS fraud exposure).
    if(!/^[\d+()\s-]+$/.test(destination))throw new InputError("Informe um celular brasileiro com DDD.");
    let value=destination.replace(/[()\s-]/g,"");
    if(/^\d{11}$/.test(value))value="+55"+value;
    else if(/^55\d{11}$/.test(value))value="+"+value;
    if(!/^\+55[1-9]\d9\d{8}$/.test(value))throw new InputError("Informe um celular brasileiro com DDD (11 dígitos) ou +55.");
    return {channel,destination:value};
  }
  throw new InputError("Selecione e-mail ou SMS.");
}
function challengeInput(body) {
  if(typeof body?.challengeId!=="string"||!uuid.test(body.challengeId)||typeof body?.code!=="string"||!/^\d{6}$/.test(body.code))throw new InputError("Informe o código de 6 dígitos.");
  return {id:body.challengeId,code:body.code};
}
export async function listRecoveryContacts(db,userId) {
  return await db.prepare('SELECT channel,destination,verified_at AS "verifiedAt" FROM recovery_contacts WHERE user_id=? ORDER BY channel').all(userId);
}
export async function clearRecoveryChallenges(db,userId) {
  await db.prepare("DELETE FROM recovery_challenges WHERE user_id=?").run(userId);
}

export function setupRecovery(app,db,{env,fetchImpl,requireUser,verifyCurrent,session,hashPassword,validPassword,digest,randomToken,limiter}) {
  const delivery=recoveryDelivery(env,fetchImpl);
  const keyed=value=>createHmac("sha256",delivery.secret).update(value).digest("hex");
  const codeHash=(id,code)=>keyed("otp:"+id+":"+code);
  const enabled=(channel,res)=>{
    if(!delivery.options[channel]){res.status(503).json({error:"Este canal de recuperação ainda não está configurado. Use outro método."});return false;}
    return true;
  };
  const readContact=db.prepare("SELECT * FROM recovery_contacts WHERE channel=? AND destination=?");
  const startIp=limiter({windowMs:60*60000,max:12,key:req=>req.ip});
  const confirmIp=limiter({windowMs:15*60000,max:40,key:req=>req.ip});
  const userLimit=limiter({windowMs:15*60000,max:12,key:req=>req.user.id});
  async function quota(bucket,max,ms,now) {
    const result=await db.query(`INSERT INTO recovery_limits(bucket,count,expires_at) VALUES($1,1,$2)
      ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN recovery_limits.expires_at <= $3 THEN 1 ELSE recovery_limits.count+1 END,
      expires_at=CASE WHEN recovery_limits.expires_at <= $3 THEN $2 ELSE recovery_limits.expires_at END
      WHERE recovery_limits.expires_at <= $3 OR recovery_limits.count < $4 RETURNING bucket`,
      [keyed("quota:"+bucket),now+ms,now,max]);
    if(!result.rows.length)throw new SendLimit();
  }
  async function createChallenge(userId,purpose,contact,sessionHash=null,id=randomUUID()){
    const now=Date.now(),code=String(randomInt(0,1000000)).padStart(6,"0");
    // Quotas are transactional, durable and shared across both purposes.
    await quota("global:"+contact.channel,contact.channel==="sms"?100:500,24*60*60000,now);
    await quota("recipient-minute:"+contact.channel+":"+contact.destination,1,60000,now);
    await quota("recipient-hour:"+contact.channel+":"+contact.destination,3,60*60000,now);
    await quota("recipient-day:"+contact.channel+":"+contact.destination,6,24*60*60000,now);
    await quota("user:"+userId,10,24*60*60000,now);
    await db.prepare("DELETE FROM recovery_challenges WHERE user_id=? AND purpose=? AND channel=?").run(userId,purpose,contact.channel);
    await db.prepare("INSERT INTO recovery_challenges(id,user_id,purpose,channel,destination,code_hash,session_hash,expires_at) VALUES(?,?,?,?,?,?,?,?)")
      .run(id,userId,purpose,contact.channel,contact.destination,codeHash(id,code),sessionHash,now+TTL);
    return {id,code,purpose,...contact};
  }
  async function send(challenge) {
    try{await delivery.send(challenge);}
    catch {
      await db.prepare("DELETE FROM recovery_challenges WHERE id=?").run(challenge.id).catch(()=>{});
      console.warn("Entrega de código de recuperação falhou (sem dados pessoais).");
      return false;
    }
    return true;
  }
  const getChallenge=db.prepare("SELECT * FROM recovery_challenges WHERE id=?");
  async function check(challenge,code) {
    if(!challenge||Number(challenge.expires_at)<=Date.now()||challenge.attempts>=5)return false;
    const ok=timingSafeEqual(Buffer.from(challenge.code_hash,"hex"),Buffer.from(codeHash(challenge.id,code),"hex"));
    if(!ok)await db.prepare("UPDATE recovery_challenges SET attempts=attempts+1 WHERE id=? AND attempts<5").run(challenge.id);
    return ok;
  }
  app.get("/api/auth/recovery/options",(_req,res)=>res.json(delivery.options));
  app.get("/api/auth/recovery/contacts",requireUser,async(req,res)=>res.json({contacts:await listRecoveryContacts(db,req.user.id),options:delivery.options}));
  app.post("/api/auth/recovery/contact/start",requireUser,startIp,userLimit,async(req,res)=>{
    const contact=inputContact(req.body);
    if(!enabled(contact.channel,res))return;
    const row=await verifyCurrent(req,res);
    if(!row)return;
    let challenge;
    try{
      challenge=await transaction(db,async()=>{
        if(!(await session(req))||(await db.prepare("SELECT password_hash FROM users WHERE id=?").get(row.id))?.password_hash!==row.password_hash)return null;
        return await createChallenge(row.id,"verify",contact,req.sessionHash);
      },row.id);
    }catch(e){if(e instanceof SendLimit)return res.status(429).json({error:"Limite de envio atingido. Aguarde antes de solicitar um novo código."});throw e;}
    if(!challenge)return res.status(401).json({error:"Entre novamente para continuar."});
    if(!await send(challenge))return res.status(503).json({error:"Não foi possível enviar o código. Tente novamente mais tarde."});
    res.json({challengeId:challenge.id,expiresIn:600});
  });
  app.post("/api/auth/recovery/contact/confirm",requireUser,confirmIp,userLimit,async(req,res)=>{
    const {id,code}=challengeInput(req.body);
    if(!delivery.secret)return res.status(503).json({error:"Recuperação por contato indisponível."});
    try{
      const outcome=await transaction(db,async()=>{
        const challenge=await getChallenge.get(id);
        if(!challenge||challenge.purpose!=="verify"||challenge.user_id!==req.user.id||challenge.session_hash!==req.sessionHash||!(await session(req))||!await check(challenge,code))return "invalid";
        const previous=await readContact.get(challenge.channel,challenge.destination);
        if(previous&&previous.user_id!==req.user.id){await db.prepare("DELETE FROM recovery_challenges WHERE id=?").run(id);return "conflict";}
        await db.query(`INSERT INTO recovery_contacts(user_id,channel,destination) VALUES($1,$2,$3)
          ON CONFLICT(user_id,channel) DO UPDATE SET destination=excluded.destination,verified_at=now()`,[req.user.id,challenge.channel,challenge.destination]);
        await clearRecoveryChallenges(db,req.user.id);
        return "ok";
      },req.user.id);
      if(outcome==="conflict")return res.status(409).json({error:"Este contato já está vinculado a outra conta."});
      if(outcome!=="ok")return res.status(400).json({error:invalid});
      res.json({contacts:await listRecoveryContacts(db,req.user.id)});
    }catch(e){if(e.code==="23505")return res.status(409).json({error:"Este contato já está vinculado a outra conta."});throw e;}
  });
  app.delete("/api/auth/recovery/contact/:channel",requireUser,userLimit,async(req,res)=>{
    if(!["email","sms"].includes(req.params.channel))throw new InputError("Canal inválido.");
    const row=await verifyCurrent(req,res);
    if(!row)return;
    const removed=await transaction(db,async()=>{
      if(!(await session(req))||(await db.prepare("SELECT password_hash FROM users WHERE id=?").get(row.id))?.password_hash!==row.password_hash)return false;
      await db.prepare("DELETE FROM recovery_contacts WHERE user_id=? AND channel=?").run(row.id,req.params.channel);
      await clearRecoveryChallenges(db,row.id);return true;
    },row.id);
    if(!removed)return res.status(401).json({error:"Entre novamente para continuar."});
    res.json({contacts:await listRecoveryContacts(db,row.id)});
  });
  app.post("/api/auth/recovery/reset/start",startIp,async(req,res)=>{
    const contact=inputContact(req.body);
    if(!enabled(contact.channel,res))return;
    // Same response and random request ID for known, unknown, throttled or deleted accounts.
    // Dispatch AFTER sending the response; no provider latency or delivery outcome is revealed.
    const id=randomUUID();
    res.status(202).json({challengeId:id,message:generic,expiresIn:600});
    void (async()=>{
      try{
        const owner=await readContact.get(contact.channel,contact.destination);
        if(!owner)return;
        const challenge=await transaction(db,async()=>{
          if((await readContact.get(contact.channel,contact.destination))?.user_id!==owner.user_id)return null;
          return await createChallenge(owner.user_id,"reset",contact,null,id);
        },owner.user_id);
        if(challenge)await send(challenge);
      }catch(e){if(!(e instanceof SendLimit))console.warn("Solicitação de recuperação não processada (sem dados pessoais).");}
    })();
  });
  app.post("/api/auth/recovery/reset/confirm",confirmIp,async(req,res)=>{
    const {id,code}=challengeInput(req.body);
    if(!delivery.secret)return res.status(503).json({error:"Recuperação por contato indisponível."});
    if(!validPassword(req.body?.password))throw new InputError("Crie uma senha de 12 a 128 caracteres.");
    const initial=await getChallenge.get(id);
    if(!initial||initial.purpose!=="reset")return res.status(400).json({error:invalid});
    const username=await transaction(db,async()=>{
      const challenge=await getChallenge.get(id);
      if(!challenge||challenge.purpose!=="reset"||challenge.user_id!==initial.user_id||!await check(challenge,code))return null;
      if((await readContact.get(challenge.channel,challenge.destination))?.user_id!==challenge.user_id)return null;
      const user=await db.prepare("SELECT username FROM users WHERE id=?").get(challenge.user_id);
      if(!user)return null;
      // Never create a session on reset. Invalidate every old session, all outstanding codes and the older backup code.
      const passwordHash=await hashPassword(req.body.password);
      await db.prepare("UPDATE users SET password_hash=?,recovery_hash=? WHERE id=?").run(passwordHash,digest(randomToken()),challenge.user_id);
      await db.prepare("DELETE FROM sessions WHERE user_id=?").run(challenge.user_id);
      await clearRecoveryChallenges(db,challenge.user_id);
      return user.username;
    },initial.user_id);
    if(!username)return res.status(400).json({error:invalid});
    res.json({ok:true,username});
  });
}
