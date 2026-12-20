import { useState } from "react";

export default function ManualVehicle({onConfirm,onCancel}) {
  const [draft,setDraft]=useState({marca:"",modelo:"",ano:"",motor:"",versao:"",combustivel_tipo:"Flex",transmissao_tipo:""});
  function field(key,value){setDraft(p=>({...p,[key]:value}));}
  const valid=draft.marca.trim()&&draft.modelo.trim()&&Number.isInteger(Number(draft.ano))&&Number(draft.ano)>=1900&&Number(draft.ano)<=2100;
  return <form className="manual-vehicle-form" onSubmit={e=>{e.preventDefault();if(!valid)return;onConfirm({...Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,v.trim()])),marca:draft.marca.trim().toUpperCase(),ano:Number(draft.ano),id:"manual-"+(globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2)}`)});}}>
    <p>Seu modelo não está no catálogo? Cadastre as especificações manualmente e preencha consumo e tanque na próxima tela.</p>
    {[[ "marca","Marca","Toyota"],["modelo","Modelo","Corolla"],["ano","Ano-modelo","2020"],["motor","Motor (opcional)","2.0"],["versao","Versão (opcional)","XEI"]].map(([key,label,placeholder])=><div className="field" key={key}><label htmlFor={"manual-vehicle-"+key}>{label}</label><input id={"manual-vehicle-"+key} value={draft[key]} onChange={e=>field(key,e.target.value)} required={["marca","modelo","ano"].includes(key)} maxLength={key==="ano"?4:100} inputMode={key==="ano"?"numeric":"text"} placeholder={placeholder}/></div>)}
    <div className="field"><label htmlFor="manual-vehicle-fuel">Combustível</label><select id="manual-vehicle-fuel" value={draft.combustivel_tipo} onChange={e=>field("combustivel_tipo",e.target.value)}>{["Flex","Gasolina","Diesel"].map(v=><option key={v}>{v}</option>)}</select></div>
    <div className="field"><label htmlFor="manual-vehicle-transmission">Câmbio (opcional)</label><select id="manual-vehicle-transmission" value={draft.transmissao_tipo} onChange={e=>field("transmissao_tipo",e.target.value)}><option value="">Não informado</option>{["Manual","Automática","Automatizada","CVT"].map(v=><option key={v}>{v}</option>)}</select></div>
    <button className="primary-button" type="submit" disabled={!valid}>Confirmar veículo manual</button><button className="secondary-button" type="button" onClick={onCancel}>Voltar</button>
  </form>;
}
