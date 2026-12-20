import { useCallback, useEffect, useId, useRef, useState } from "react";
import { apiRequest } from "../utils/api.js";
import { Brand, PasswordField } from "./AuthGate.jsx";
import AppIcon from "./AppIcon.jsx";
import "./AdminPanel.css";
import AdminUsers from "./AdminUsers.jsx";

const statuses={pending:"Pendente",reviewing:"Em análise",resolved:"Resolvido"};
const priorities={low:"Baixa",normal:"Normal",high:"Alta"};
const categories={bug:"Bug",suggestion:"Sugestão"};
const fuels={gasolina:"Gasolina",diesel:"Diesel"};
const formatDate=v=>v?new Date(v).toLocaleString("pt-BR"):"—";
const money=v=>(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

function Login({screen,onLogin,onLogout,onRetry}) {
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");
    try{
      await apiRequest("/api/auth/login",{method:"POST",body:{username,password}});
      setPassword("");onLogin();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <main className="admin-login">
    <section className="admin-login-intro">
      <Brand/>
      <div><span className="admin-kicker">ADMINISTRAÇÃO</span><h1>Acompanhe o que move o Abastece+.</h1><p>Gerencie os relatos da comunidade e acompanhe a operação do aplicativo.</p></div>
      <a href="/">← Voltar ao aplicativo</a>
    </section>
    <section className="admin-login-side">
      <div className="admin-login-card">
        <span className="admin-kicker">ÁREA RESTRITA</span>
        {screen.kind==="loading"?<p role="status">Verificando acesso…</p>:screen.kind==="denied"?<>
          <h2>Acesso restrito</h2><p>Esta conta não possui permissão administrativa. Entre com uma conta autorizada.</p>
          <button className="primary-button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await onLogout();}catch(e){setError(e.message);}finally{setBusy(false);}}}>Trocar de conta</button>
        </>:screen.kind==="error"?<>
          <h2>Não foi possível verificar o acesso</h2><p role="alert">{screen.message}</p><button className="primary-button" onClick={onRetry}>Tentar novamente</button>
        </>:<>
          <h2>Entrar no painel</h2><p>Utilize sua conta autorizada pelo responsável do sistema.</p>
          <form className="auth-form" onSubmit={submit}>
            <div className="auth-field"><label htmlFor="admin-username">Usuário</label><input id="admin-username" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required maxLength={32}/></div>
            <PasswordField id="admin-password" value={password} onChange={setPassword}/>
            <button className="primary-button" disabled={busy}>{busy?"Entrando…":"Acessar painel"}</button>
            <a className="auth-link" href="/?recuperar=1">Esqueci minha senha</a>
          </form>
        </>}
        {error&&<p className="admin-alert" role="alert">{error}</p>}
        <a className="admin-back-mobile" href="/">Voltar ao aplicativo</a>
      </div>
    </section>
  </main>;
}
function Metric({label,value,icon,tone}){
  return <div className="admin-metric"><div><span>{label}</span><AppIcon name={icon} size={21}/></div><strong className={tone||""}>{value??"—"}</strong></div>;
}
function Status({value}){return <span className={"admin-status "+value}>{statuses[value]}</span>;}
function Priority({value}){return <span className={"admin-priority "+value}>{priorities[value]}</span>;}
function Bars({title,items,total}){
  return <section className="admin-chart"><h2>{title}</h2>{items.map(([label,count,tone])=><div className="admin-bar-row" key={label}><div><span>{label}</span><strong>{count}</strong></div><div className="admin-bar"><span className={tone} style={{width:(total?count/total*100:0)+"%"}}/></div></div>)}</section>;
}
function Select({label,value,onChange,items,all}){
  const fieldId=useId();
  return <div className="admin-field"><label htmlFor={fieldId}>{label}</label><select id={fieldId} value={value} onChange={e=>onChange(e.target.value)}>{all&&<option value="">Todos</option>}{Object.entries(items).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>;
}
function ReportDetails({report,request,onChanged,onClose}){
  const detailRef=useRef(null);
  useEffect(()=>{detailRef.current?.scrollIntoView({block:"start",behavior:"instant"});detailRef.current?.focus({preventScroll:true});},[]);
  const [status,setStatus]=useState(report.status);
  const [priority,setPriority]=useState(report.priority);
  const [note,setNote]=useState(report.adminNote);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function mutate(remove){
    if(remove&&!window.confirm("Excluir este report definitivamente? A ação também o remove da conta do autor."))return;
    setBusy(true);setError("");
    try{
      await request("/api/admin/reports/"+report.id,remove?{method:"DELETE"}:{method:"PATCH",body:{status,priority,adminNote:note}});
      onChanged(remove?"Report excluído.":"Report atualizado.");
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <section ref={detailRef} tabIndex={-1} className="admin-detail" aria-label="Detalhes do report">
    <div className="admin-section-heading"><div><span className="admin-kicker">{categories[report.category]}</span><h2>{report.title}</h2></div><button className="secondary-button" disabled={busy} onClick={onClose}>Fechar</button></div>
    <p className="admin-subtle">Enviado por <strong>{report.username}</strong> · {formatDate(report.createdAt)}</p>
    <div className="admin-description">{report.description}</div>
    <form onSubmit={e=>{e.preventDefault();mutate(false);}}>
      <div className="admin-edit-grid"><Select label="Status" value={status} onChange={setStatus} items={statuses}/><Select label="Prioridade" value={priority} onChange={setPriority} items={priorities}/></div>
      <label className="admin-field"><span>Anotação interna (somente administradores)</span><textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={4000} rows={5} placeholder="Registre o diagnóstico ou a ação realizada."/></label>
      <p className="admin-subtle">Última revisão: {formatDate(report.reviewedAt)}</p>
      {error&&<p className="admin-alert" role="alert">{error}</p>}
      <div className="admin-actions"><button className="primary-button" disabled={busy} type="submit">{busy?"Aguarde…":"Salvar alterações"}</button><button className="admin-danger" type="button" disabled={busy} onClick={()=>mutate(true)}>Excluir report</button></div>
    </form>
  </section>;
}
function Pagination({data,onPage}){
  const pages=Math.max(1,Math.ceil(data.total/data.pageSize));
  return <div className="admin-pagination"><span>{data.total} registro(s) · Página {data.page} de {pages}</span><div><button className="secondary-button" disabled={data.page<=1} onClick={()=>onPage(data.page-1)}>Anterior</button><button className="secondary-button" disabled={data.page>=pages} onClick={()=>onPage(data.page+1)}>Próxima</button></div></div>;
}
function Records({tab,request,onChanged,initialUser,onInspect}){
  const reports=tab==="reports";
  const defaults={category:"",status:"",priority:"",fuel:"",from:"",to:"",userId:""};
  const initial={...defaults,userId:initialUser?.id||""};
  const [draft,setDraft]=useState(initial);
  const [query,setQuery]=useState(initial);
  const [page,setPage]=useState(1);
  const [refresh,setRefresh]=useState(0);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [selected,setSelected]=useState(null);
  const [deleting,setDeleting]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({...query,page:String(page)});
    request("/api/admin/"+tab+"?"+params,{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted){setResult(data);setError("");setLoading(false);}
    }).catch(e=>{if(!controller.signal.aborted){setError(e.message);setLoading(false);}});
    return ()=>controller.abort();
  },[tab,query,page,refresh,request]);
  function update(k,v){setDraft(d=>({...d,[k]:v}));}
  function reload(message){
    setSelected(null);setNotice(message);setError("");setLoading(true);setRefresh(n=>n+1);onChanged();
  }
  function filters(next){setSelected(null);setNotice("");setLoading(true);setPage(1);setQuery({...next});}
  async function removePrice(r){
    if(!window.confirm("Remover a publicação de "+r.stationName+" da comunidade? Esta ação é definitiva."))return;
    setDeleting(r.id);setError("");
    try{await request("/api/admin/community/"+r.id,{method:"DELETE"});reload("Publicação removida.");}
    catch(e){setError(e.message);}finally{setDeleting("");}
  }
  return <section className="admin-records">
    <div className="admin-section-heading"><div><h2>{reports?"Bugs e sugestões":"Preços publicados pela comunidade"}</h2><p className="admin-subtle">{reports?"Consulte, priorize e acompanhe a resolução dos relatos.":"Modere contribuições indevidas sem alterar o preço informado pelo autor."}</p></div><button className="secondary-button" onClick={()=>reload("")} disabled={loading||!!deleting}>Atualizar</button></div>
    {query.userId&&<p className="admin-notice">Filtrando contribuições de {initialUser?.username||query.userId}. <button className="secondary-button" onClick={()=>{setDraft(defaults);filters(defaults);}}>Limpar usuário</button></p>}
    <form className="admin-filters" onSubmit={e=>{e.preventDefault();filters(draft);}}>
      {reports?<><Select label="Categoria" items={categories} all value={draft.category} onChange={v=>update("category",v)}/><Select label="Status" items={statuses} all value={draft.status} onChange={v=>update("status",v)}/><Select label="Prioridade" items={priorities} all value={draft.priority} onChange={v=>update("priority",v)}/></>:<Select label="Combustível" items={fuels} all value={draft.fuel} onChange={v=>update("fuel",v)}/>}
      <label className="admin-field"><span>De (UTC)</span><input type="date" value={draft.from} onChange={e=>update("from",e.target.value)}/></label>
      <label className="admin-field"><span>Até (UTC)</span><input type="date" value={draft.to} onChange={e=>update("to",e.target.value)}/></label>
      <div className="admin-filter-actions"><button className="primary-button" type="submit">Filtrar</button><button className="secondary-button" type="button" onClick={()=>{setDraft(defaults);filters(defaults);}}>Limpar</button></div>
    </form>
    {notice&&<p className="admin-notice" role="status">{notice}</p>}
    {error&&<p className="admin-alert" role="alert">{error}</p>}
    {loading?<p className="admin-empty" role="status">Carregando registros…</p>:result&&!error?<><div className="admin-table-wrap"><table className="admin-table">
      <thead><tr>{(reports?["Report","Autor / data","Status","Prioridade","Ação"]:["Posto / município","Combustível","Preço por litro","Autor / atualização","Ação"]).map(s=><th key={s} scope="col">{s}</th>)}</tr></thead>
      <tbody>{result.items.map(r=><tr key={r.id}>
        {reports?<><td data-label="Report"><span className="admin-row-title">{r.title}</span><span className="admin-cell-sub">{categories[r.category]}</span></td><td data-label="Autor / data"><button className="admin-author-link" onClick={()=>onInspect({id:r.userId,username:r.username})}>{r.username}</button><span className="admin-cell-sub">{formatDate(r.createdAt)}</span></td><td data-label="Status"><Status value={r.status}/></td><td data-label="Prioridade"><Priority value={r.priority}/></td><td className="admin-table-action"><button className="secondary-button" onClick={()=>setSelected(r)}>Detalhes</button></td></>:<><td data-label="Posto / município"><span className="admin-row-title">{r.stationName}</span><span className="admin-cell-sub">{r.municipality? r.municipality.name+" · "+r.municipality.uf.toUpperCase():r.municipalityId}{r.reference?" · "+r.reference:""}</span></td><td data-label="Combustível">{fuels[r.fuel]}</td><td data-label="Preço por litro" className="admin-price">{money(r.priceCents)}</td><td data-label="Autor / atualização"><button className="admin-author-link" onClick={()=>onInspect({id:r.userId,username:r.username})}>{r.username}</button><span className="admin-cell-sub">{formatDate(r.updatedAt)}</span></td><td className="admin-table-action"><button className="admin-danger" disabled={!!deleting} onClick={()=>removePrice(r)}>{deleting===r.id?"Removendo…":"Remover"}</button></td></>}
      </tr>)}</tbody>
    </table></div>{!result.items.length&&<p className="admin-empty">Nenhum registro encontrado para os filtros selecionados.</p>}<Pagination data={result} onPage={p=>{setSelected(null);setLoading(true);setPage(p);}}/></>:null}
    {selected&&<ReportDetails key={selected.id} report={selected} request={request} onChanged={reload} onClose={()=>setSelected(null)}/>}
  </section>;
}
function Dashboard({user,onLogout,onDenied}){
  const [tab,setTab]=useState("overview");
  const [contextUser,setContextUser]=useState(null);
  function switchTab(id,user=null){setContextUser(user);setTab(id);}
  const [metrics,setMetrics]=useState(null);
  const [error,setError]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [leaving,setLeaving]=useState(false);
  const request=useCallback(async(path,opts)=>{
    try{return await apiRequest(path,opts);}
    catch(e){if((e.status===401&&!(opts?.method==="DELETE"&&path.startsWith("/api/admin/users/")))||e.status===403)onDenied(e.status);throw e;}
  },[onDenied]);
  useEffect(()=>{
    const controller=new AbortController();
    request("/api/admin/overview",{signal:controller.signal}).then(data=>{if(!controller.signal.aborted){setMetrics(data);setError("");}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return()=>controller.abort();
  },[refresh,request]);
  const changed=()=>setRefresh(x=>x+1);
  const nav=[["overview","Visão geral","dashboard"],["users","Usuários","account"],["reports","Reports","reports"],["community","Comunidade","stations"]];
  return <main className="admin-layout">
    <aside className="admin-nav">
      <Brand/><span className="admin-nav-caption">ADMINISTRAÇÃO</span>
      <nav aria-label="Menu administrativo">{nav.map(([id,label,icon])=><button key={id} className={tab===id?"active":""} aria-current={tab===id?"page":undefined} onClick={()=>{switchTab(id);changed();}}><AppIcon name={icon} size={22}/>{label}</button>)}</nav>
      <div className="admin-nav-bottom"><a href="/">← Aplicativo</a><button disabled={leaving} onClick={async()=>{setLeaving(true);try{await onLogout();}catch(e){setError(e.message);setLeaving(false);}}}>Sair da conta</button></div>
    </aside>
    <div className="admin-workspace">
      <header className="admin-header"><div><span className="admin-kicker">PAINEL ADMINISTRATIVO</span><h1>{nav.find(n=>n[0]===tab)[1]}</h1></div><div className="admin-user"><AppIcon name="account" size={30}/><div><strong>{user.username}</strong><span>Administrador</span></div></div></header>
      {error&&<p className="admin-alert" role="alert">{error} <button className="secondary-button" onClick={changed}>Tentar novamente</button></p>}
      {tab==="overview"?metrics?<><div className="admin-metrics">
        <Metric label="Reports recebidos" value={metrics.total} icon="reports"/>
        <Metric label="Pendentes" value={metrics.pending} icon="bug" tone="admin-yellow"/>
        <Metric label="Em análise" value={metrics.reviewing} icon="idea"/>
        <Metric label="Resolvidos" value={metrics.resolved} icon="reports" tone="admin-green"/>
      </div><div className="admin-chart-grid">
        <Bars title="Categoria dos reports" total={metrics.total} items={[["Bugs",metrics.bugs,"bug"],["Sugestões",metrics.suggestions,"suggestion"]]}/>
        <Bars title="Acompanhamento" total={metrics.total} items={[["Pendentes",metrics.pending,"pending"],["Em análise",metrics.reviewing,"reviewing"],["Resolvidos",metrics.resolved,"resolved"]]}/>
      </div><h2 className="admin-section-title">Comunidade e utilização</h2><div className="admin-metrics admin-metrics-three">
        <Metric label="Contas cadastradas" value={metrics.users} icon="account"/>
        <Metric label="Publicações armazenadas" value={metrics.publications} icon="stations"/>
        <Metric label="Publicações nos últimos 7 dias" value={metrics.recentPublications} icon="stations" tone="admin-green"/>
      </div><div className="admin-actions"><button className="primary-button" onClick={()=>switchTab("users")}>Gerenciar usuários →</button><button className="secondary-button" onClick={()=>switchTab("reports")}>Gerenciar reports →</button><button className="secondary-button" onClick={changed}>Atualizar indicadores</button></div></>:<p className="admin-empty" role="status">Carregando indicadores…</p>:tab==="users"?<AdminUsers key={"users:"+ (contextUser?.id||"all")} request={request} initialUser={contextUser} onRecords={(section,u)=>switchTab(section,u)} onChanged={changed}/>:<Records key={tab+":"+(contextUser?.id||"all")} tab={tab} request={request} onChanged={changed} initialUser={contextUser} onInspect={u=>switchTab("users",u)}/>}
    </div>
  </main>;
}
export default function AdminPanel(){
  const [screen,setScreen]=useState({kind:"loading"});
  const [attempt,setAttempt]=useState(0);
  const verify=()=>{setScreen({kind:"loading"});setAttempt(n=>n+1);};
  const denied=useCallback(status=>setScreen({kind:status===401?"login":"denied"}),[]);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest("/api/admin/me",{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setScreen({kind:"ready",user:data.user});
    }).catch(e=>{
      if(!controller.signal.aborted){
        if(e.status===401||e.status===403)denied(e.status);
        else setScreen({kind:"error",message:e.message});
      }
    });
    return()=>controller.abort();
  },[attempt,denied]);
  async function logout(){await apiRequest("/api/auth/logout",{method:"POST"});setScreen({kind:"login"});}
  return screen.kind==="ready"?<Dashboard user={screen.user} onLogout={logout} onDenied={denied}/>:<Login screen={screen} onLogin={verify} onLogout={logout} onRetry={verify}/>;
}
