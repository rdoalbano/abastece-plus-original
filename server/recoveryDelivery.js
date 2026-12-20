// All credentials remain server-side. No development endpoint exposes secret codes.
export function recoveryDelivery(env, fetchImpl=fetch) {
  const secret = typeof env.RECOVERY_CODE_SECRET==="string" && /^[a-f0-9]{64}$/i.test(env.RECOVERY_CODE_SECRET) ? Buffer.from(env.RECOVERY_CODE_SECRET,"hex") : null;
  const email = !!(secret && env.RESEND_API_KEY && env.RECOVERY_EMAIL_FROM);
  const messagingService = /^MG[a-f0-9]{32}$/i.test(env.TWILIO_MESSAGING_SERVICE_SID||"") ? env.TWILIO_MESSAGING_SERVICE_SID : null;
  const sms = !!(secret && /^AC[a-f0-9]{32}$/i.test(env.TWILIO_ACCOUNT_SID||"") && env.TWILIO_AUTH_TOKEN &&
    (messagingService || /^\+[1-9]\d{7,14}$/.test(env.TWILIO_FROM_NUMBER||"")));
  async function send({channel,destination,code,purpose,id}) {
    const subject = purpose==="verify"?"Confirme seu contato — Abastece+":"Recuperação de senha — Abastece+";
    const message = purpose==="verify"
      ? `Abastece+: seu código para confirmar o contato é ${code}. Válido por 10 minutos. Não compartilhe o código. Se não solicitou, ignore.`
      : `Abastece+: seu código para redefinir a senha é ${code}. Válido por 10 minutos. Não compartilhe o código. Se não solicitou, ignore.`;
    let response;
    const common={method:"POST",signal:AbortSignal.timeout(8000),redirect:"error"};
    if(channel==="email" && email) {
      response=await fetchImpl("https://api.resend.com/emails",{...common,
        headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"abastece-recovery/"+id},
        body:JSON.stringify({from:env.RECOVERY_EMAIL_FROM,to:[destination],subject,text:message})});
    } else if(channel==="sms" && sms) {
      const smsText=`Abastece+: codigo ${code} para ${purpose==="verify"?"confirmar contato":"recuperar a senha"}. Valido por 10 min. Nao compartilhe. Se nao solicitou, ignore.`;
      const body=new URLSearchParams({To:destination,Body:smsText,
        ...(messagingService?{MessagingServiceSid:messagingService}:{From:env.TWILIO_FROM_NUMBER})});
      response=await fetchImpl("https://api.twilio.com/2010-04-01/Accounts/"+env.TWILIO_ACCOUNT_SID+"/Messages.json",{...common,
        headers:{"Authorization":"Basic "+Buffer.from(env.TWILIO_ACCOUNT_SID+":"+env.TWILIO_AUTH_TOKEN).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},
        body:body.toString()});
    } else throw new Error("Canal indisponível");
    // Never log provider response bodies: they may contain a code or phone number.
    if(!response.ok) throw new Error("Envio rejeitado pelo provedor");
  }
  return {secret,options:{email,sms},send};
}
