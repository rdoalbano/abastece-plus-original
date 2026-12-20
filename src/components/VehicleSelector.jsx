import { useEffect, useState } from "react";
import { normalizeText } from "../utils/fuelCompatibility.js";
import { findResearchedTank } from "../utils/tank.js";
import LoadingSpinner from "./LoadingSpinner";
import ManualVehicle from "./ManualVehicle";
import "./VehicleSelector.css";

const popular=["TOYOTA","VOLKSWAGEN","CHEVROLET","FIAT","HONDA","HYUNDAI","FORD","RENAULT","NISSAN","JEEP"];
const periodLabel=p=>p.reference?`PBEV ${p.year} (referência)`:String(p.year);
const filterText=(value,query)=>normalizeText(value).includes(normalizeText(query));

export default function VehicleSelector({confirmedVehicle,onVehicleSelect}) {
  const [changing,setChanging]=useState(false);
  const [manual,setManual]=useState(false);
  const [brand,setBrand]=useState("");
  const [model,setModel]=useState("");
  const [period,setPeriod]=useState(null);
  const [choice,setChoice]=useState(null);
  const [modelYear,setModelYear]=useState("");
  const [query,setQuery]=useState("");
  const [result,setResult]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const selecting=!confirmedVehicle||changing;
  const endpoint=period?"versions":model?"periods":brand?"models":"brands";
  const params=new URLSearchParams({...brand&&{brand},...model&&{model},...period&&{period:period.id}});
  const url=`/api/catalog/${endpoint}?${params}`;
  const requestKey=url+"#"+attempt;
  useEffect(()=>{
    if(!selecting||manual)return;
    const controller=new AbortController();
    fetch(url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])})
      .then(async response=>{
        if(!response.ok)throw new Error("Não foi possível carregar o catálogo local.");
        const items=await response.json();
        if(!Array.isArray(items))throw new Error("Resposta inválida do catálogo local.");
        if(!controller.signal.aborted)setResult({key:requestKey,items});
      })
      .catch(error=>{if(!controller.signal.aborted)setResult({key:requestKey,error:error.message});});
    return ()=>controller.abort();
  },[url,requestKey,selecting,manual]);
  const ready=result?.key===requestKey;
  const items=ready?result.items||[]:[];
  const error=ready?result.error:null;
  const loading=!ready;
  function reset(){
    setBrand("");setModel("");setPeriod(null);setChoice(null);setModelYear("");setQuery("");
  }
  function confirm(vehicle){
    onVehicleSelect(vehicle);
    reset();setManual(false);setChanging(false);
  }
  const actualYear=Number(modelYear);
  const yearValid=Number.isInteger(actualYear)&&actualYear>=1900&&actualYear<=2100;
  function confirmChoice(){
    if(!choice)return;
    if(choice.ano_referencia){
      if(!yearValid)return;
      const vehicle={...choice,id:choice.id+"-my"+actualYear,ano:actualYear};
      const tank=findResearchedTank(vehicle);
      confirm(tank?{...vehicle,capacidade_tanque_litros:tank.liters,fonte_capacidade_tanque:tank}:vehicle);
    } else confirm(choice);
  }
  if(manual)return <section className="vehicle-selector"><h2>Cadastro manual</h2><ManualVehicle onCancel={()=>setManual(false)} onConfirm={confirm}/></section>;
  if(!selecting)return <section className="vehicle-selector">
    <h2>Seu veículo</h2>
    <div className="confirmed-vehicle">
      <div className="confirmed-vehicle-info"><small>VEÍCULO SELECIONADO</small><strong>{confirmedVehicle.marca} {confirmedVehicle.modelo}</strong>
        <span>{[confirmedVehicle.ano,confirmedVehicle.motor,confirmedVehicle.combustivel_tipo,confirmedVehicle.transmissao_tipo].filter(Boolean).join(" • ")}</span>
        {confirmedVehicle.versao&&<span>{confirmedVehicle.versao}</span>}
        {confirmedVehicle.ano_referencia&&<span>Ano informado por você · referência de consumo PBEV {confirmedVehicle.edicaoPBEV}</span>}
        {!String(confirmedVehicle.id).startsWith("local-")&&!String(confirmedVehicle.id).startsWith("manual-")&&<span>Cadastro anterior preservado. Você pode alterar para uma versão do catálogo local.</span>}
      </div>
      <div className="button-group"><button onClick={()=>{reset();setChanging(true);}}>Alterar</button><button onClick={()=>{if(window.confirm("Deseja realmente remover o veículo cadastrado?"))confirm(null);}}>Remover</button></div>
    </div>
  </section>;
  const brands=endpoint==="brands"?[...items].sort((a,b)=>{
    const ai=popular.indexOf(a),bi=popular.indexOf(b);
    return (ai<0?99:ai)-(bi<0?99:bi)||String(a).localeCompare(String(b),"pt-BR");
  }):[];
  const search=endpoint==="brands"||endpoint==="models"||endpoint==="versions";
  return <section className="vehicle-selector">
    <h2>{changing?"Alterar veículo":"Escolha seu veículo"}</h2>
    {changing&&<button type="button" onClick={()=>{reset();setChanging(false);}}>Cancelar alteração</button>}
    <h3>{period?`${brand} ${model} · ${periodLabel(period)} — versão`:model?`${brand} ${model} — ano-modelo`:brand?`${brand} — modelo`:"Selecione a marca"}</h3>
    {(brand||model||period)&&<button type="button" onClick={()=>{
      setQuery("");setChoice(null);setModelYear("");
      if(period)setPeriod(null);else if(model)setModel("");else setBrand("");
    }}>← Voltar {period?"aos anos":model?"aos modelos":"às marcas"}</button>}
    {search&&<div className="field"><label htmlFor="vehicle-search">Buscar {endpoint==="brands"?"marca":endpoint==="models"?"modelo":"versão"}</label><input id="vehicle-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Digite para filtrar"/></div>}
    {loading&&<LoadingSpinner/>}
    {error&&<div className="fuel-warning" role="alert"><p>{error} O cadastro manual continua disponível.</p><button onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button></div>}
    {!loading&&!error&&<>
      {items.length===0&&<p className="fuel-warning">Nenhuma opção encontrada. Cadastre seu veículo manualmente.</p>}
      {endpoint==="brands"&&<div className="vehicle-brands">{brands.filter(x=>filterText(x,query)).map(x=><button key={x} onClick={()=>{setBrand(x);setQuery("");}}>{x}</button>)}</div>}
      {endpoint==="models"&&<div className="vehicle-models">{items.filter(x=>filterText(x,query)).map(x=><button key={x} onClick={()=>{setModel(x);setQuery("");}}>{x}</button>)}</div>}
      {endpoint==="periods"&&<>
        <p className="source-note">Ano-modelo confirmado nas fichas históricas ou edição de referência do PBEV quando o ano-modelo não consta na tabela.</p>
        <div className="vehicle-years">{items.map(x=><button key={x.id} onClick={()=>{setPeriod(x);setQuery("");}}>{periodLabel(x)}</button>)}</div>
      </>}
      {endpoint==="versions"&&<>
        <div className="vehicle-versions">{items.filter(v=>filterText([v.versao,v.motor,v.combustivel_tipo,v.transmissao_tipo].join(" "),query)).map(v=><button key={v.id} className={choice?.id===v.id?"selected":""} onClick={()=>{setChoice(v);setModelYear("");}}>
          <strong>{v.motor||v.versao}</strong><span>{v.versao}</span><small>{[v.combustivel_tipo,v.transmissao_tipo].filter(Boolean).join(" • ")}</small>
          <small>{v.consumo_catalogo.urbano&&v.consumo_catalogo.rodoviario?"Consumo disponível":"Consumo a informar"} · {v.capacidade_tanque_litros?`${v.capacidade_tanque_litros} L`:"Tanque a confirmar"}</small>
        </button>)}</div>
        {choice&&<>
          {choice.ano_referencia&&<div className="field"><p className="fuel-warning">A tabela PBEV {choice.edicaoPBEV} não confirma o ano-modelo. Confira se esta versão corresponde ao seu carro antes de utilizar o consumo como referência.</p><label htmlFor="catalog-year">Ano-modelo do seu veículo</label><input id="catalog-year" value={modelYear} inputMode="numeric" maxLength={4} placeholder="Ex.: 2026" onChange={e=>setModelYear(e.target.value.replace(/\D/g,""))}/></div>}
          <button className="confirm-vehicle-button" onClick={confirmChoice} disabled={choice.ano_referencia&&!yearValid}>Confirmar veículo</button>
        </>}
      </>}
    </>}
    <button type="button" className="change-vehicle-button" onClick={()=>{reset();setManual(true);}}>Cadastrar veículo manualmente</button>
  </section>;
}
