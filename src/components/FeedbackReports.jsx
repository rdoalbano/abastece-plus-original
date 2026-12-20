import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../utils/api.js";
import AppIcon from "./AppIcon.jsx";
import "./FeedbackReports.css";

const typeLabels = { bug: "Bug", suggestion: "Sugestão" };

export default function FeedbackReports({ active }) {
  const [category,setCategory]=useState("bug");
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [listing,setListing]=useState(null);
  const [refresh,setRefresh]=useState(0);
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState(null);
  const busy=useRef(false);
  const requestId=useRef(null);

  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    apiRequest("/api/reports",{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setListing({reports:data.reports,error:null});})
      .catch(error=>{if(!controller.signal.aborted)setListing(previous=>({reports:previous?.reports??[],error:error.message}));});
    return ()=>controller.abort();
  },[active,refresh]);

  const valid=title.trim().length>=3&&description.trim().length>=10;
  function edit(setter,value){
    setter(value);requestId.current=null;setNotice(null);
  }
  async function send(event){
    event.preventDefault();
    if(!valid||busy.current)return;
    busy.current=true;setPending(true);setNotice(null);
    requestId.current ??= globalThis.crypto?.randomUUID?.() ?? null;
    try {
      const data=await apiRequest("/api/reports",{method:"POST",body:{category,title,description,...(requestId.current?{requestId:requestId.current}:{})}});
      setTitle("");setDescription("");requestId.current=null;
      setNotice({kind:"success",text:`Report recebido! Protocolo: ${data.report.id.slice(0,8).toUpperCase()}. Obrigado pelo feedback.`});
      setRefresh(n=>n+1);
    }catch(error){setNotice({kind:"error",text:error.message});}
    finally{busy.current=false;setPending(false);}
  }
  async function remove(report){
    if(busy.current||!window.confirm(`Excluir seu report “${report.title}”?`))return;
    busy.current=true;setPending(true);setNotice(null);
    try{
      await apiRequest(`/api/reports/${encodeURIComponent(report.id)}`,{method:"DELETE"});
      setNotice({kind:"success",text:"Report excluído."});
      setRefresh(n=>n+1);
    }catch(error){setNotice({kind:"error",text:error.message});}
    finally{busy.current=false;setPending(false);}
  }

  return <div className="feedback-page">
    <section className="panel feedback-form-panel">
      <div className="feedback-heading">
        <span className="feedback-heading-icon"><AppIcon name="reports"/></span>
        <div><h2>Ajude a melhorar o Abastece+</h2><p>Encontrou um problema ou teve uma ideia? Envie seu feedback.</p></div>
      </div>
      <form className="feedback-form" onSubmit={send}>
        <div className="feedback-types" role="group" aria-label="Tipo de report">
          <button type="button" className={category==="bug"?"selected":""} aria-pressed={category==="bug"} disabled={pending} onClick={()=>edit(setCategory,"bug")}>
            <AppIcon name="bug" size={22}/><span><strong>Reportar bug</strong><small>Erro ou comportamento inesperado</small></span>
          </button>
          <button type="button" className={category==="suggestion"?"selected":""} aria-pressed={category==="suggestion"} disabled={pending} onClick={()=>edit(setCategory,"suggestion")}>
            <AppIcon name="idea" size={22}/><span><strong>Enviar sugestão</strong><small>Ideia para melhorar o aplicativo</small></span>
          </button>
        </div>
        <div className="field"><label htmlFor="feedback-title">Título</label>
          <input id="feedback-title" value={title} onChange={e=>edit(setTitle,e.target.value)} placeholder={category==="bug"?"Ex.: Erro ao publicar preço":"Ex.: Filtrar postos favoritos"} minLength={3} maxLength={120} required disabled={pending}/>
        </div>
        <div className="field"><label htmlFor="feedback-description">Descrição</label>
          <textarea id="feedback-description" value={description} onChange={e=>edit(setDescription,e.target.value)}
            placeholder={category==="bug"?"Em qual tela aconteceu? O que você tentou fazer e qual erro apareceu?":"Descreva sua ideia e como ela ajudaria no dia a dia."}
            rows={5} minLength={10} maxLength={2000} required disabled={pending}/>
          <div className="feedback-field-footer"><small>Não inclua senhas, chaves de API ou dados pessoais.</small><small>{description.length}/2000</small></div>
        </div>
        <button className="primary-button feedback-submit" type="submit" disabled={!valid||pending}>{pending?"Enviando…":"Enviar report"}</button>
        <small className="source-note">Somente você e o responsável pelo Abastece+ têm acesso ao conteúdo.</small>
        {notice&&<div className={notice.kind==="error"?"fuel-warning":"fuel-compatible"} role={notice.kind==="error"?"alert":"status"}>{notice.text}</div>}
      </form>
    </section>
    <section className="panel feedback-history">
      <div className="feedback-history-heading"><div><h2>Meus reports</h2><p>Acompanhe o que você já enviou.</p></div>
        <button type="button" className="secondary-button" onClick={()=>setRefresh(n=>n+1)} disabled={pending}>Atualizar</button></div>
      {!listing?<div className="feedback-empty" role="status">Carregando reports…</div>:<>
        {listing.error&&<div className="fuel-warning" role="alert">{listing.error} <button type="button" className="text-button" onClick={()=>setRefresh(n=>n+1)}>Tentar novamente</button></div>}
        {!listing.error&&listing.reports.length===0&&<div className="feedback-empty">Você ainda não enviou nenhum report.</div>}
        {listing.reports.map(report=><details className="feedback-record" key={report.id}>
          <summary><AppIcon name={report.category==="bug"?"bug":"idea"} size={20}/><span className="feedback-record-main"><strong>{report.title}</strong><small>{typeLabels[report.category]} · {new Date(report.createdAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</small></span><span className="feedback-received">Recebido</span></summary>
          <div className="feedback-record-detail"><p>{report.description}</p><small>Protocolo: {report.id.slice(0,8).toUpperCase()}</small><button className="text-button feedback-delete" type="button" disabled={pending} onClick={()=>remove(report)}>Excluir report</button></div>
        </details>)}
      </>}
    </section>
  </div>;
}
