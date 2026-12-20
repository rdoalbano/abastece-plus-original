import test from "node:test";
import assert from "node:assert/strict";
import {createTestApp} from "./testDatabase.js";
import {setAdmin} from "../server/admin.js";
import {migrateDatabase} from "../server/database.js";
import {recoveryDelivery} from "../server/recoveryDelivery.js";

const env={RECOVERY_CODE_SECRET:"a".repeat(64),RESEND_API_KEY:"test-only",RECOVERY_EMAIL_FROM:"Abastece+ <test@example.com>",TWILIO_ACCOUNT_SID:"AC"+"b".repeat(32),TWILIO_AUTH_TOKEN:"test-only",TWILIO_MESSAGING_SERVICE_SID:"MG"+"c".repeat(32)};
const password="senha longa original 123";
const nextPassword="senha longa alterada 456";
const email={channel:"email",destination:"motorista@example.com"};
const sms={channel:"sms",destination:"(85) 99999-1234"};
function codeFrom(text){return text.match(/\b\d{6}\b/)?.[0];}
const wrong=code=>code==="111111"?"222222":"111111";

test("recuperação por contatos: migração, verificação, proteção, expiração, recuperação e exclusão",async()=>{
  const messages=[];
  const fetchImpl=async(url,init)=>{
    assert.equal(init.redirect,"error");
    if(url==="https://api.resend.com/emails"){
      const data=JSON.parse(init.body);
      assert.equal(init.headers.Authorization,"Bearer test-only");
      assert.match(init.headers["Idempotency-Key"],/^abastece-recovery\//);
      messages.push({channel:"email",destination:data.to[0],code:codeFrom(data.text),subject:data.subject});
    }else if(url.includes("api.twilio.com/2010-04-01/Accounts/")){
      const data=new URLSearchParams(init.body);
      assert.equal(data.get("MessagingServiceSid"),env.TWILIO_MESSAGING_SERVICE_SID);
      assert.match(init.headers.Authorization,/^Basic /);
      messages.push({channel:"sms",destination:data.get("To"),code:codeFrom(data.get("Body"))});
    }else throw new Error("unexpected network");
    return Response.json({id:"test-message"},{status:201});
  };
  const {app,db}=await createTestApp({env,fetchImpl});
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const cookies={};
  async function call(path,who,method="GET",body={},csrf=true){
    const response=await fetch(base+path,{method,headers:{...(cookies[who]?{Cookie:cookies[who]}:{}),...(csrf?{"X-Abastece-Request":"1"}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method==="GET"?{}:{body:JSON.stringify(body)})});
    if(response.headers.get("set-cookie"))cookies[who]=response.headers.get("set-cookie").split(";")[0];
    return {status:response.status,body:await response.json()};
  }
  const contactStart=(who,contact,pass=password)=>call("/api/auth/recovery/contact/start",who,"POST",{...contact,currentPassword:pass});
  const contactConfirm=(who,id,code)=>call("/api/auth/recovery/contact/confirm",who,"POST",{challengeId:id,code});
  const resetStart=contact=>call("/api/auth/recovery/reset/start",undefined,"POST",contact);
  const resetConfirm=(id,code,pass=nextPassword)=>call("/api/auth/recovery/reset/confirm",undefined,"POST",{challengeId:id,code,password:pass});
  async function waitForMessage(index){
    for(let i=0;i<100&&!messages[index];i++)await new Promise(r=>setTimeout(r,20));
    assert.ok(messages[index]?.code,"Expected provider to receive temporary code");
    return messages[index];
  }
  // Quotas themselves are verified; advance only test database windows so we need not wait a minute.
  const advanceLimits=()=>db.query("UPDATE recovery_limits SET expires_at=0");
  try{
    assert.deepEqual((await call("/api/auth/recovery/options")).body,{email:true,sms:true});
    const created=await call("/api/auth/register","motorista","POST",{username:"motorista",password});
    const legacy=created.body.recoveryCode;
    assert.equal(created.status,201);
    assert.equal((await call("/api/auth/register","other","POST",{username:"other",password})).status,201);
    // Existing user and admin rights survive migration 004.
    await setAdmin(db,"motorista",true);
    await db.exec("DROP TABLE recovery_challenges,recovery_contacts,recovery_limits; DELETE FROM schema_migrations WHERE version='004_recovery.sql';");
    await migrateDatabase(db);
    assert.equal((await call("/api/auth/login","motorista","POST",{username:"motorista",password})).status,200);
    assert.equal((await call("/api/admin/me","motorista")).status,200);
    assert.deepEqual((await call("/api/auth/recovery/contacts","motorista")).body.contacts,[]);
    assert.equal((await call("/api/auth/recovery/contacts")).status,401);
    assert.equal((await contactStart("motorista",email,"incorrect")).status,401);
    assert.equal((await contactStart("motorista",{channel:"sms",destination:"+19999999999"})).status,400);
    const verifiedStart=await contactStart("motorista",{...email,destination:" MOTORISTA@EXAMPLE.COM "});
    assert.equal(verifiedStart.status,200);assert.ok(!Object.hasOwn(verifiedStart.body,"code"));
    const msg0=await waitForMessage(0);
    assert.equal(msg0.destination,email.destination);
    assert.deepEqual((await call("/api/auth/recovery/contacts","motorista")).body.contacts,[]);
    assert.equal((await contactConfirm("other",verifiedStart.body.challengeId,msg0.code)).status,400);
    assert.equal((await contactConfirm("motorista",verifiedStart.body.challengeId,wrong(msg0.code))).status,400);
    const stored=await db.prepare("SELECT code_hash,attempts FROM recovery_challenges WHERE id=?").get(verifiedStart.body.challengeId);
    assert.equal(stored.attempts,1);assert.notEqual(stored.code_hash,msg0.code);
    assert.equal((await contactConfirm("motorista",verifiedStart.body.challengeId,msg0.code)).status,200);
    assert.equal((await contactConfirm("motorista",verifiedStart.body.challengeId,msg0.code)).status,400);
    assert.equal((await contactStart("motorista",email)).status,429);
    assert.equal((await call("/api/data/export","motorista")).body.recoveryContacts[0].destination,email.destination);
    const smsStart=await contactStart("motorista",sms);
    assert.equal(smsStart.status,200);
    const msg1=await waitForMessage(1);
    assert.equal(msg1.destination,"+5585999991234");
    assert.equal((await contactConfirm("motorista",smsStart.body.challengeId,msg1.code)).status,200);
    // Expired and unknown accounts return an indistinguishable reset start shape.
    await advanceLimits();
    const unknown=await resetStart({...email,destination:"nonexistent@example.com"});
    const first=await resetStart(email);
    assert.equal(unknown.status,202);assert.equal(first.status,202);
    assert.equal(unknown.body.message,first.body.message);
    assert.deepEqual(Object.keys(unknown.body).sort(),Object.keys(first.body).sort());
    const msg2=await waitForMessage(2);
    await db.prepare("UPDATE recovery_challenges SET expires_at=? WHERE id=?").run(Date.now()-1,first.body.challengeId);
    assert.equal((await resetConfirm(first.body.challengeId,msg2.code)).status,400);
    await advanceLimits();
    const attempt=await resetStart(sms);
    const msg3=await waitForMessage(3);
    for(let i=0;i<5;i++)assert.equal((await resetConfirm(attempt.body.challengeId,wrong(msg3.code))).status,400);
    assert.equal((await resetConfirm(attempt.body.challengeId,msg3.code)).status,400);
    await advanceLimits();
    const valid=await resetStart(email);
    const msg4=await waitForMessage(4);
    assert.equal((await call("/api/auth/recovery/reset/confirm",undefined,"POST",{challengeId:valid.body.challengeId,code:msg4.code,password:nextPassword},false)).status,403);
    assert.equal((await resetConfirm(valid.body.challengeId,msg4.code,"short")).status,400);
    assert.equal((await resetConfirm(valid.body.challengeId,msg4.code)).body.username,"motorista");
    assert.equal((await resetConfirm(valid.body.challengeId,msg4.code)).status,400);
    assert.equal((await call("/api/auth/session","motorista")).body.user,null);
    assert.equal((await call("/api/auth/login","motorista","POST",{username:"motorista",password})).status,401);
    assert.equal((await call("/api/auth/recover","motorista","POST",{username:"motorista",password,recoveryCode:legacy})).status,401);
    assert.equal((await call("/api/auth/login","motorista","POST",{username:"motorista",password:nextPassword})).status,200);
    assert.equal((await call("/api/admin/me","motorista")).status,200);
    assert.equal((await call("/api/auth/recovery/contacts","motorista")).body.contacts.length,2);
    assert.equal((await call("/api/auth/recovery/contact/sms","motorista","DELETE",{currentPassword:nextPassword})).status,200);
    assert.equal((await call("/api/auth/recovery/contacts","motorista")).body.contacts.length,1);
    assert.equal((await call("/api/auth/recovery/contacts","other")).body.contacts.length,0);
    assert.equal((await call("/api/auth/account","motorista","DELETE",{currentPassword:nextPassword})).status,200);
    assert.equal((await db.prepare("SELECT count(*) n FROM recovery_contacts").get()).n,0);
    assert.equal((await db.prepare("SELECT count(*) n FROM recovery_challenges").get()).n,0);
  }finally{await new Promise(resolve=>server.close(resolve));await db.close();}
});
test("provedores desativados sem segredo, credenciais ou remetente válido",()=>{
  assert.deepEqual(recoveryDelivery({}).options,{email:false,sms:false});
  assert.deepEqual(recoveryDelivery({...env,RECOVERY_CODE_SECRET:"weak"}).options,{email:false,sms:false});
  assert.deepEqual(recoveryDelivery({...env,RESEND_API_KEY:"",TWILIO_AUTH_TOKEN:""}).options,{email:false,sms:false});
});
