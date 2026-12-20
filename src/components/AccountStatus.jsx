import {useEffect,useState} from "react";
import {apiRequest} from "../utils/api.js";
import "./AccountStatus.css";

const statuses={active:"Ativa",warned:"Advertida",suspended:"Suspensa",banned:"Banida"};
const actions={warn:"Advertência",suspend:"Suspensão",ban:"Banimento",restore:"Regularização"};
const time=v=>v==null?"—":new Date(v).toLocaleString("pt-BR");
function StatusContent({data}){
  return <>
    <div className="account-status-line"><span>Estado atual</span><strong className={"account-status-badge "+data.status}>{statuses[data.status]||"Desconhecido"}</strong></div>
    {data.status==="active"?<p>Você pode utilizar os recursos da sua conta normalmente.</p>:data.status==="warned"?<p>Sua conta recebeu uma advertência, mas continua com acesso ao aplicativo.</p>:data.status==="suspended"?<p>O acesso às funcionalidades está temporariamente bloqueado até o fim da suspensão.</p>:<p>O acesso às funcionalidades está bloqueado por tempo indeterminado.</p>}
    {data.reason&&<div className="account-status-reason"><strong>Motivo</strong><p>{data.reason}</p></div>}
    {data.suspendedUntil&&<div className="account-status-line"><span>Suspensão até</span><strong>{time(data.suspendedUntil)}</strong></div>}
    <details className="account-status-history">
      <summary>Histórico de moderação ({data.total??0})</summary>
      {data.history?.length?<div className="account-status-events">{data.history.map(e=><div className="account-status-event" key={e.id}><div><strong>{actions[e.action]}</strong><span>{time(e.createdAt)}</span></div><p>{e.reason}</p>{e.suspendedUntil&&<small>Prazo: {time(e.suspendedUntil)}</small>}</div>)}</div>:<p>Nenhuma ocorrência registrada.</p>}
      {data.total>data.history?.length&&<p className="account-status-small">Exibindo as {data.history.length} ocorrências mais recentes.</p>}
    </details>
  </>;
}
export function AccountStatus(){
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    async function load(){
      try{const result=await apiRequest("/api/auth/account-status",{signal:c.signal});if(!c.signal.aborted){setData(result);setError("");}}
      catch(e){if(!c.signal.aborted)setError(e.message);}
    }
    load();
    const timer=setInterval(load,20000);
    return()=>{c.abort();clearInterval(timer);};
  },[attempt]);
  return <section className="panel account-panel account-status-panel">
    <div className="account-status-heading"><h2>Estado da conta</h2><button className="secondary-button" onClick={()=>setAttempt(n=>n+1)}>Atualizar</button></div>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    {data?<StatusContent data={data}/>:!error&&<p role="status">Verificando estado da conta…</p>}
  </section>;
}
export function RestrictedAccount({user,data,onLogout,onRefresh,onDeleted}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [deleting,setDeleting]=useState(false);
  const [password,setPassword]=useState("");
  async function run(fn){
    setBusy(true);setError("");
    try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function exportData(){
    const result=await apiRequest("/api/data/export");
    const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="abastece-meus-dados.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="auth-card account-restricted">
    <h2>Minha conta</h2><p>Usuário: <strong>{user.username}</strong></p>
    <div className="account-restricted-note">{data.status==="suspended"?"Conta temporariamente suspensa":"Conta banida"}</div>
    <div className="account-status-panel"><StatusContent data={data}/></div>
    <p>Você ainda pode consultar a situação da conta, exportar seus dados ou sair. O acesso ao restante do aplicativo está bloqueado.</p>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    <button className="primary-button" disabled={busy} onClick={()=>run(onRefresh)}>Atualizar estado da conta</button>
    <button className="secondary-button" disabled={busy} onClick={()=>run(exportData)}>Exportar meus dados</button>
    <button className="secondary-button" disabled={busy} onClick={()=>run(onLogout)}>Sair da conta</button>
    {!deleting?<button className="auth-link account-danger" disabled={busy} onClick={()=>setDeleting(true)}>Excluir minha conta</button>:<form className="auth-form" onSubmit={e=>{e.preventDefault();if(!window.confirm("Excluir todos os dados desta conta definitivamente?"))return;run(async()=>{await apiRequest("/api/auth/account",{method:"DELETE",body:{currentPassword:password}});onDeleted();});}}>
      <label className="auth-field"><span>Senha atual</span><input required type="password" autoComplete="current-password" maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="secondary-button account-danger" disabled={busy}>Excluir definitivamente</button><button className="auth-link" type="button" onClick={()=>{setDeleting(false);setPassword("");}} disabled={busy}>Cancelar</button>
    </form>}
  </section>;
}
