import {useEffect,useState} from "react";
import {apiRequest} from "../utils/api.js";
import "./RecoveryFlows.css";

const channelLabel = { email: "E-mail" };
const emptyOptions={email:false,sms:false};
function useOptions(){
  const [state,setState]=useState({loading:true,options:emptyOptions,error:""});
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest("/api/auth/recovery/options",{signal:controller.signal}).then(options=>{
      if(!controller.signal.aborted)setState({loading:false,options,error:""});
    }).catch(e=>{if(!controller.signal.aborted)setState({loading:false,options:emptyOptions,error:e.message});});
    return()=>controller.abort();
  },[]);
  return state;
}
function Message({error,notice}){return <>{error&&<p className="auth-error" role="alert">{error}</p>}{notice&&<p className="recovery-notice" role="status">{notice}</p>}</>;}
function ChannelButtons({channel,onChange,options,busy}){
  return <div className="recovery-channel-buttons" role="group" aria-label="Método de recuperação">
    {Object.entries(channelLabel).map(([id,label])=><button type="button" key={id} aria-pressed={channel===id} className={"recovery-channel "+(channel===id?"selected":"")} disabled={!options[id]||busy} onClick={()=>onChange(id)}>{label}{!options[id]&&<small>Indisponível</small>}</button>)}
  </div>;
}
function ContactInput({channel,value,onChange,id="recovery-destination"}){
  return <div className="auth-field"><label htmlFor={id}>{channel==="email"?"Endereço de e-mail":"Número do celular com DDD"}</label>
    <input id={id} type={channel==="email"?"email":"tel"} inputMode={channel==="email"?"email":"tel"} autoComplete={channel==="email"?"email":"tel"} placeholder={channel==="email"?"voce@exemplo.com":"(85) 99999-9999"} value={value} onChange={e=>onChange(e.target.value)} required maxLength={channel==="email"?254:23}/>
    {channel==="sms"&&<small>Celular brasileiro com DDD, incluindo o nono dígito.</small>}</div>;
}
function CodeInput({value,onChange,id="recovery-otp"}){
  return <div className="auth-field"><label htmlFor={id}>Código de 6 dígitos</label><input className="recovery-otp" id={id} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={value} onChange={e=>onChange(e.target.value.replace(/\D/g,"").slice(0,6))} required placeholder="000000"/></div>;
}
function Password({id,label,value,onChange,newPassword=false}){
  const [visible,setVisible]=useState(false);
  return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="password-wrap"><input id={id} type={visible?"text":"password"} autoComplete={newPassword?"new-password":"current-password"} required minLength={newPassword?12:undefined} maxLength={128} value={value} onChange={e=>onChange(e.target.value)}/><button type="button" onClick={()=>setVisible(v=>!v)} aria-pressed={visible}>{visible?"Ocultar":"Mostrar"}</button></div>{newPassword&&<small>Use pelo menos 12 caracteres.</small>}</div>;
}
function Countdown({until}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const remaining=Math.max(0,Math.ceil((until-now)/1000));
  return <p className="auth-help">{remaining>0?`Solicite outro código após ${remaining}s, se necessário.`:"Se não recebeu, volte e solicite outro código."}</p>;
}
export function RecoveryReset({onBack,onLegacy,onSuccess}){
  const {loading,options,error:optionsError}=useOptions();
  const [chosen,setChosen]=useState("");
  const channel=chosen||(options.email?"email":"sms");
  const [destination,setDestination]=useState("");
  const [challenge,setChallenge]=useState(null);
  const [code,setCode]=useState("");
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function start(e){
    e.preventDefault();setError("");setBusy(true);
    try{
      const result=await apiRequest("/api/auth/recovery/reset/start",{method:"POST",body:{channel,destination}});
      setChallenge({...result,retryAt:Date.now()+60000});setCode("");setPassword("");setConfirm("");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function finish(e){
    e.preventDefault();setError("");
    if(password!==confirm){setError("As senhas não coincidem.");return;}
    setBusy(true);
    try{
      const result=await apiRequest("/api/auth/recovery/reset/confirm",{method:"POST",body:{challengeId:challenge.challengeId,code,password}});
      setPassword("");setConfirm("");setCode("");onSuccess(result.username);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div className="recovery-flow">
    <h2>{challenge?"Redefinir senha":"Esqueci minha senha"}</h2>
    <p>{challenge?"Insira o código temporário recebido e crie uma nova senha.":"Escolha um contato que você já confirmou na sua conta."}</p>
    {loading?<p role="status" className="auth-help">Verificando métodos disponíveis…</p>:challenge?<form className="auth-form" onSubmit={finish}>
      <Message notice={challenge.message}/>
      <CodeInput value={code} onChange={setCode}/>
      <Password id="recovery-new-password" label="Nova senha" value={password} onChange={setPassword} newPassword/>
      <Password id="recovery-confirm-password" label="Confirmar nova senha" value={confirm} onChange={setConfirm} newPassword/>
      <p className="auth-help">O código é válido por até 10 minutos e aceita no máximo cinco tentativas.</p>
      <Message error={error}/>
      <button className="primary-button" disabled={busy}>{busy?"Aguarde…":"Redefinir senha"}</button>
      <Countdown until={challenge.retryAt}/>
      <button className="secondary-button" type="button" disabled={busy} onClick={()=>{setChallenge(null);setError("");setCode("");setPassword("");setConfirm("");}}>Alterar contato ou reenviar</button>
    </form>:<>
      {(options.email||options.sms)?<form className="auth-form" onSubmit={start}>
        <ChannelButtons channel={channel} options={options} busy={busy} onChange={v=>{setChosen(v);setDestination("");setError("");}}/>
        <ContactInput channel={channel} value={destination} onChange={setDestination}/>
        <Message error={error}/>
        <button className="primary-button" disabled={busy||!options[channel]}>{busy?"Enviando…":"Enviar código"}</button>
      </form>:<Message error={optionsError||"O envio por e-mail ou SMS ainda não está configurado. Utilize seu código de recuperação de emergência."}/>}
    </>}
    <button className="auth-link" type="button" disabled={busy} onClick={onLegacy}>Usar código de emergência</button>
    <button className="auth-link" type="button" disabled={busy} onClick={onBack}>Voltar para entrar</button>
  </div>;
}

export function RecoveryContacts({onboarding=false}){
  const [state,setState]=useState({loading:true,contacts:[],options:emptyOptions});
  const [retry,setRetry]=useState(0);
  const [action,setAction]=useState(null);
  const [destination,setDestination]=useState("");
  const [password,setPassword]=useState("");
  const [code,setCode]=useState("");
  const [challenge,setChallenge]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest("/api/auth/recovery/contacts",{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted){setState({loading:false,...data});setError("");}
    }).catch(e=>{if(!controller.signal.aborted){setState(s=>({...s,loading:false}));setError(e.message);}});
    return()=>controller.abort();
  },[retry]);
  function choose(channel,remove=false){
    setAction({channel,remove});setPassword("");setDestination("");setCode("");setChallenge(null);setError("");setNotice("");
  }
  function close(){setAction(null);setPassword("");setDestination("");setCode("");setChallenge(null);setError("");}
  async function start(e){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      if(action.remove){
        if(!window.confirm("Remover este contato de recuperação? Você não poderá mais usá-lo para redefinir sua senha."))return;
        const data=await apiRequest("/api/auth/recovery/contact/"+action.channel,{method:"DELETE",body:{currentPassword:password}});
        setState(s=>({...s,contacts:data.contacts}));close();setNotice("Contato removido.");
      }else{
        const data=await apiRequest("/api/auth/recovery/contact/start",{method:"POST",body:{channel:action.channel,destination,currentPassword:password}});
        setChallenge({...data,retryAt:Date.now()+60000});setPassword("");
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function finish(e){
    e.preventDefault();setBusy(true);setError("");
    try{
      const data=await apiRequest("/api/auth/recovery/contact/confirm",{method:"POST",body:{challengeId:challenge.challengeId,code}});
      setState(s=>({...s,contacts:data.contacts}));close();setNotice("Contato confirmado! Agora ele pode ser usado para recuperar sua senha.");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div className={"recovery-settings "+(onboarding?"recovery-onboarding-settings":"")}>
    {!onboarding&&<><h2>Recuperação por e-mail</h2><p>Confirme um contato agora para redefinir sua senha caso esqueça.</p></>}
    {state.loading?<p role="status">Carregando métodos de recuperação…</p>:<>
      {!state.options.email&&!state.options.sms&&<p className="auth-help">O envio de códigos ainda não foi configurado pelo responsável do aplicativo.</p>}
      <div className="recovery-methods">
        {Object.entries(channelLabel).map(([channel,label])=>{
          const contact=state.contacts.find(c=>c.channel===channel);
          return <div key={channel} className="recovery-method"><div className="recovery-method-info"><strong>{label}</strong><p>{contact?contact.destination:"Não cadastrado"}</p>{contact&&<span className="recovery-verified">✓ Confirmado</span>}</div>
            <div className="recovery-method-actions"><button type="button" className="secondary-button" disabled={busy||!state.options[channel]} onClick={()=>choose(channel)}>{contact?"Alterar":"Cadastrar"}</button>{contact&&<button type="button" className="auth-link recovery-remove" disabled={busy} onClick={()=>choose(channel,true)}>Remover</button>}</div>
          </div>;
        })}
      </div>
      {action&&<div className="recovery-action">
        <h3>{action.remove?"Remover contato":challenge?"Confirmar "+channelLabel[action.channel]:"Cadastrar "+channelLabel[action.channel]}</h3>
        {challenge?<form className="auth-form" onSubmit={finish}>
          <p>Enviamos o código para <strong>{destination}</strong>. Digite-o em até 10 minutos.</p>
          <CodeInput id="contact-code" value={code} onChange={setCode}/>
          <button className="primary-button" disabled={busy}>{busy?"Verificando…":"Confirmar contato"}</button>
          <Countdown until={challenge.retryAt}/>
          <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setChallenge(null);setCode("");setError("");}}>Reenviar ou editar contato</button>
        </form>:<form className="auth-form" onSubmit={start}>
          {!action.remove&&<ContactInput id="contact-destination" channel={action.channel} value={destination} onChange={setDestination}/>}
          <Password id="contact-current-password" label="Senha atual" value={password} onChange={setPassword}/>
          <p className="auth-help">Confirme sua senha por segurança.{!action.remove?" O contato atual permanece válido até a confirmação do novo.":""}</p>
          <button className={action.remove?"secondary-button recovery-remove":"primary-button"} disabled={busy}>{busy?"Aguarde…":action.remove?"Remover contato":"Enviar código"}</button>
        </form>}
        <button className="auth-link" type="button" disabled={busy} onClick={close}>Cancelar</button>
      </div>}
    </>}
    <Message error={error} notice={notice}/>
    {error&&!action&&<button type="button" className="secondary-button" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button>}
  </div>;
}
export function RecoveryOnboarding({code,onContinue,BackupCode}){
  const {loading,options,error}=useOptions();
  if(loading)return <p role="status">Carregando opções de segurança…</p>;
  if(!options.email&&!options.sms)return <><Message error={error}/><BackupCode code={code} onContinue={onContinue}/></>;
  return <div className="recovery-flow">
    <h2>Proteja sua conta</h2><p>Cadastre e confirme seu e-mail ou celular para recuperar a senha quando precisar. Você também pode fazer isso na aba Conta.</p>
    <RecoveryContacts onboarding/>
    <button className="primary-button" type="button" onClick={onContinue}>Continuar</button>
    {code&&<details className="recovery-backup"><summary>Código de emergência (opcional)</summary><BackupCode code={code} onContinue={onContinue} label="Continuar"/></details>}
  </div>;
}
