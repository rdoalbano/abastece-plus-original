import {useEffect,useState,useRef} from "react";
import "./AdminUsers.css";

const statusNames={active:"Ativa",warned:"Advertida",suspended:"Suspensa",banned:"Banida"};
const actions={warn:"Advertir",suspend:"Suspender",ban:"Banir",restore:"Regularizar",delete:"Excluir definitivamente"};
const events={warn:"Advertência",suspend:"Suspensão",ban:"Banimento",restore:"Regularização"};
const date=v=>v==null?"—":new Date(v).toLocaleString("pt-BR");
function StateBadge({status}){return <span className={"admin-account-badge "+status}>{statusNames[status]}</span>;}
function PageNav({data,onPage}){
  const max=Math.max(1,Math.ceil(data.total/data.pageSize));
  return <div className="admin-pagination"><span>{data.total} registro(s) · Página {data.page} de {max}</span><div><button className="secondary-button" disabled={data.page<=1} onClick={()=>onPage(data.page-1)}>Anterior</button><button className="secondary-button" disabled={data.page>=max} onClick={()=>onPage(data.page+1)}>Próxima</button></div></div>;
}
function ActionForm({user,action,request,onCancel,onSaved}){
  const [reason,setReason]=useState("");
  const [days,setDays]=useState("7");
  const [confirmation,setConfirmation]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const title=action==="restore"?(user.status==="banned"?"Desbanir":user.status==="suspended"?"Encerrar suspensão":"Regularizar conta"):actions[action];
  async function submit(e){
    e.preventDefault();if(busy)return;
    setBusy(true);setError("");
    try{
      if(action==="delete"){
        if(confirmation!==user.username){setError("Digite exatamente o nome de usuário para confirmar.");return;}
        await request("/api/admin/users/"+user.id,{method:"DELETE",body:{reason,confirmation,currentPassword:password}});
      }else await request("/api/admin/users/"+user.id+"/moderation",{method:"POST",body:{action,reason,...(action==="suspend"?{days:Number(days)}:{})}});
      setPassword("");onSaved(action==="delete",title==="Excluir definitivamente"?"Conta excluída definitivamente.":"Ação registrada com sucesso.");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <form className={"admin-user-action-form "+(action==="delete"?"destructive":"")} onSubmit={submit}>
    <h3>{title} · {user.username}</h3>
    <p className="admin-subtle">{action==="warn"?"O usuário continuará com acesso, mas receberá a advertência no estado da conta.":action==="suspend"?"O acesso ficará bloqueado até o término do prazo informado.":action==="ban"?"O acesso permanecerá bloqueado até uma regularização administrativa.":action==="restore"?"A conta voltará a ter acesso normal; o histórico será preservado.":"Esta ação apaga definitivamente a conta e seus dados vinculados do banco ativo. Não pode ser desfeita pelo painel."}</p>
    {action==="suspend"&&<label className="admin-field"><span>Duração da suspensão (dias)</span><input type="number" min={1} max={365} step={1} required value={days} onChange={e=>setDays(e.target.value)}/></label>}
    <label className="admin-field"><span>Motivo {action==="delete"?"(registro operacional)":"(visível ao usuário)"}</span><textarea required minLength={5} maxLength={500} rows={4} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Descreva o motivo da ação sem incluir dados pessoais de terceiros."/></label>
    {action==="delete"&&<>
      <label className="admin-field"><span>Digite o nome do usuário para confirmar: {user.username}</span><input required value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off"/></label>
      <label className="admin-field"><span>Sua senha de administrador</span><input type="password" required maxLength={128} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
    </>}
    {error&&<p className="admin-alert" role="alert">{error}</p>}
    <div className="admin-actions"><button type="submit" className={action==="delete"||action==="ban"?"admin-danger":"primary-button"} disabled={busy||reason.trim().length<5||(action==="delete"&&confirmation!==user.username)}>{busy?"Aguarde…":"Confirmar "+title.toLowerCase()}</button><button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>Cancelar</button></div>
  </form>;
}
function UserDetail({id,request,onClose,onSaved,onRecords,revision,refresh}){
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [action,setAction]=useState("");
  const ref=useRef(null);
  useEffect(()=>{
    const controller=new AbortController();
    request("/api/admin/users/"+id,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted){setData(result);setError("");}})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return()=>controller.abort();
  },[id,request,revision]);
  useEffect(()=>{ref.current?.scrollIntoView({block:"start",behavior:"instant"});ref.current?.focus({preventScroll:true});},[]);
  if(error)return <section className="admin-detail" ref={ref} tabIndex={-1}><p className="admin-alert">{error}</p><button className="secondary-button" onClick={onClose}>Fechar</button></section>;
  if(!data)return <section className="admin-detail" ref={ref} tabIndex={-1}><p role="status">Carregando dados do usuário…</p></section>;
  const u=data.user;
  const protectedUser=u.isAdmin;
  return <section className="admin-detail admin-user-detail" ref={ref} tabIndex={-1} aria-label="Detalhes do usuário">
    <div className="admin-section-heading"><div><span className="admin-kicker">CONTA</span><h2>{u.username}</h2></div><div className="admin-actions"><StateBadge status={u.status}/><button className="secondary-button" onClick={onClose}>Fechar</button></div></div>
    <div className="admin-user-identity"><div><span>ID de usuário</span><strong>{u.id}</strong></div><div><span>Cadastro</span><strong>{date(u.createdAt)}</strong></div><div><span>Tipo de conta</span><strong>{u.isAdmin?"Administrador":"Usuário"}</strong></div><div><span>E-mail</span><strong>{u.emailVerified?"Verificado":"Não verificado"}</strong></div></div>
    {u.reason&&<div className="admin-description"><strong>Motivo atual: </strong>{u.reason}{u.suspendedUntil&&<p>Até {date(u.suspendedUntil)}</p>}</div>}
    <div className="admin-user-activity"><button className="secondary-button" onClick={()=>onRecords("reports",u)}><strong>{u.reports}</strong><span>Reports · visualizar</span></button><button className="secondary-button" onClick={()=>onRecords("community",u)}><strong>{u.publications}</strong><span>Publicações · visualizar</span></button><div><strong>{u.warnings}</strong><span>Advertências no histórico</span></div></div>
    <h3>Ações de moderação</h3>
    {protectedUser?<p className="admin-notice">Esta conta é administrativa e está protegida contra punições e exclusões neste painel.</p>:<>
      <div className="admin-user-action-buttons">
        <button className="secondary-button" disabled={u.restricted} onClick={()=>setAction("warn")}>Advertir</button>
        <button className="secondary-button" disabled={u.status==="banned"} onClick={()=>setAction("suspend")}>Suspender</button>
        <button className="admin-danger" disabled={u.status==="banned"} onClick={()=>setAction("ban")}>Banir</button>
        <button className="primary-button" disabled={u.status==="active"} onClick={()=>setAction("restore")}>{u.status==="banned"?"Desbanir":u.status==="suspended"?"Encerrar suspensão":"Regularizar"}</button>
        <button className="admin-danger" onClick={()=>setAction("delete")}>Excluir definitivamente</button>
      </div>
      {action&&<ActionForm key={action} user={u} action={action} request={request} onCancel={()=>setAction("")} onSaved={(deleted,message)=>{setAction("");onSaved(deleted,message);if(!deleted)refresh();}}/>}
    </>}
    <div className="admin-section-heading"><h3>Histórico de moderação ({data.total})</h3></div>
    <div className="admin-moderation-events">{data.history.map(e=><article key={e.id}><div><strong>{events[e.action]}</strong><span>{date(e.createdAt)} · {e.operator||"Administrador removido"}</span></div><p>{e.reason}</p>{e.suspendedUntil&&<small>Prazo: {date(e.suspendedUntil)}</small>}</article>)}</div>
    {!data.history.length&&<p className="admin-subtle">Nenhuma ocorrência registrada para esta conta.</p>}
    {data.total>data.history.length&&<p className="admin-subtle">Exibindo as {data.history.length} últimas ocorrências.</p>}
  </section>;
}
function Deletions({request,onBack}){
  const [page,setPage]=useState(1),[result,setResult]=useState(null),[error,setError]=useState("");
  useEffect(()=>{
    const c=new AbortController();
    request("/api/admin/users/deletions?page="+page,{signal:c.signal}).then(data=>{if(!c.signal.aborted){setResult(data);setError("");}}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return()=>c.abort();
  },[page,request]);
  return <section className="admin-records">
    <div className="admin-section-heading"><div><h2>Registro de exclusões</h2><p className="admin-subtle">Somente o identificador interno da conta excluída, motivo, operador e data são retidos neste registro.</p></div><button className="secondary-button" onClick={onBack}>Voltar aos usuários</button></div>
    {error&&<p className="admin-alert">{error}</p>}
    {result&&<><div className="admin-moderation-events">{result.items.map(e=><article key={e.id}><div><strong>Exclusão definitiva</strong><span>{date(e.createdAt)} · {e.operator||"Administrador removido"}</span></div><small>ID: {e.targetId}</small><p>{e.reason}</p></article>)}</div>{!result.items.length&&<p className="admin-empty">Nenhuma exclusão registrada.</p>}<PageNav data={result} onPage={setPage}/></>}
  </section>;
}
export default function AdminUsers({request,initialUser,onRecords,onChanged}){
  const [selected,setSelected]=useState(initialUser?.id||null);
  const [draft,setDraft]=useState({search:"",status:""});
  const [query,setQuery]=useState(draft);
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [detailRevision,setDetailRevision]=useState(0);
  const [result,setResult]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [showDeletions,setShowDeletions]=useState(false);
  useEffect(()=>{
    const c=new AbortController();
    const params=new URLSearchParams({...query,page:String(page)});
    request("/api/admin/users?"+params,{signal:c.signal}).then(data=>{if(!c.signal.aborted){setResult(data);setError("");setLoading(false);}}).catch(e=>{if(!c.signal.aborted){setError(e.message);setLoading(false);}});
    return()=>c.abort();
  },[query,page,revision,request]);
  function filters(next){setDraft(next);setQuery({...next});setPage(1);setSelected(null);setLoading(true);setNotice("");}
  function reload(){setLoading(true);setRevision(n=>n+1);setDetailRevision(n=>n+1);}
  function saved(deleted,message){setNotice(message);if(deleted)setSelected(null);setLoading(true);setRevision(n=>n+1);onChanged();}
  if(showDeletions)return <Deletions request={request} onBack={()=>setShowDeletions(false)}/>;
  return <>
    {result&&<div className="admin-users-summary">{[["total","Total cadastrado"],["active","Ativas"],["warned","Advertidas"],["suspended","Suspensas"],["banned","Banidas"]].map(([key,label])=><button key={key} className={"admin-user-summary "+key+(query.status===(key==="total"?"":key)?" selected":"")} onClick={()=>filters({...draft,status:key==="total"?"":key})}><span>{label}</span><strong>{result.summary[key]}</strong></button>)}</div>}
    <section className="admin-records">
      <div className="admin-section-heading"><div><h2>Usuários cadastrados</h2><p className="admin-subtle">Encontre a conta pelo nome de usuário ou ID e consulte suas contribuições e infrações.</p></div><div className="admin-actions"><button className="secondary-button" onClick={reload} disabled={loading}>Atualizar</button><button className="secondary-button" onClick={()=>setShowDeletions(true)}>Registro de exclusões</button></div></div>
      <form className="admin-filters" onSubmit={e=>{e.preventDefault();filters(draft);}}>
        <label className="admin-field admin-user-search"><span>Buscar usuário ou ID</span><input value={draft.search} maxLength={100} placeholder="Nome de usuário ou ID" onChange={e=>setDraft(d=>({...d,search:e.target.value}))}/></label>
        <label className="admin-field"><span>Estado da conta</span><select value={draft.status} onChange={e=>setDraft(d=>({...d,status:e.target.value}))}><option value="">Todos</option>{Object.entries(statusNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <div className="admin-filter-actions"><button className="primary-button" type="submit">Buscar</button><button className="secondary-button" type="button" onClick={()=>filters({search:"",status:""})}>Limpar</button></div>
      </form>
      {notice&&<p className="admin-notice" role="status">{notice}</p>}
      {error&&<p className="admin-alert" role="alert">{error}</p>}
      {loading?<p className="admin-empty" role="status">Carregando usuários…</p>:result&&!error?<><div className="admin-table-wrap"><table className="admin-table admin-users-table">
        <thead><tr>{["Usuário / ID","Estado","Data de cadastro","Contribuições","Advertências","Ação"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{result.items.map(u=><tr key={u.id}>
          <td data-label="Usuário"><strong className="admin-row-title">{u.username}</strong><span className="admin-cell-sub admin-user-id">{u.id}</span>{u.isAdmin&&<span className="admin-cell-sub">Administrador · protegido</span>}</td>
          <td data-label="Estado"><StateBadge status={u.status}/></td>
          <td data-label="Cadastro">{date(u.createdAt)}</td>
          <td data-label="Contribuições">{u.reports} reports<span className="admin-cell-sub">{u.publications} preços</span></td>
          <td data-label="Advertências">{u.warnings}</td>
          <td className="admin-table-action"><button className="secondary-button" onClick={()=>setSelected(u.id)}>Gerenciar</button></td>
        </tr>)}</tbody>
      </table></div>{!result.items.length&&<p className="admin-empty">Nenhum usuário encontrado.</p>}<PageNav data={result} onPage={p=>{setPage(p);setSelected(null);setLoading(true);}}/></>:null}
    </section>
    {selected&&<UserDetail key={selected} id={selected} request={request} onClose={()=>setSelected(null)} onSaved={saved} onRecords={onRecords} revision={detailRevision} refresh={()=>setDetailRevision(n=>n+1)}/>}
  </>;
}
