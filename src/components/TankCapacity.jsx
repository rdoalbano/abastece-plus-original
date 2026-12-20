import { useState } from "react";
import { decimal } from "../utils/dashboard.js";
import { tankNumber } from "../utils/tank.js";
import "./Tank.css";

export default function TankCapacity({vehicle,capacity,profile,onOverride}) {
  const [draft,setDraft]=useState("");
  const valid=tankNumber(draft);
  const label=capacity?.kind==="manual"?"Informada por você":capacity?.kind==="reference"?"Referência confirmada por você":capacity?.kind==="api"?"Ficha salva anteriormente":capacity?.kind==="researched"?"Ficha ou manual pesquisado":"Catálogo local · ficha técnica";
  const query=encodeURIComponent([vehicle.marca,vehicle.modelo,vehicle.ano,vehicle.versao,vehicle.motor,"capacidade tanque combustível manual Brasil"].filter(Boolean).join(" "));
  return <section className="panel tank-capacity">
    <div className="tank-heading"><div><h2>Capacidade do tanque</h2><p>{vehicle.marca} {vehicle.modelo} · {vehicle.ano}</p></div>{capacity&&<strong className="tank-capacity-value">{decimal(capacity.liters,Number.isInteger(capacity.liters)?0:1)} <small>L</small></strong>}</div>
    {capacity?<div className="tank-source"><span className="tank-source-label">{label}</span><small>{capacity.url?<a href={capacity.url} target="_blank" rel="noreferrer">{capacity.label} ↗</a>:capacity.label}{capacity.version?` · ${capacity.version}`:""}</small></div>
      :<p className="fuel-warning" role="status">Capacidade não confirmada para esta versão. Informe o valor nominal indicado no manual.</p>}
    <form className="tank-manual" onSubmit={e=>{e.preventDefault();if(valid!==null){onOverride({liters:valid,kind:"manual",label:"Manual do veículo / informação do motorista",url:null});setDraft("");}}}>
      <div className="field"><label htmlFor="tank-capacity-input">{capacity?"Alterar capacidade (L)":"Informar capacidade (L)"}</label><input id="tank-capacity-input" inputMode="decimal" placeholder={capacity?decimal(capacity.liters,1):"Ex.: 55"} value={draft} onChange={e=>setDraft(e.target.value)} aria-invalid={draft!==""&&valid===null}/><small>{draft!==""&&valid===null?"Digite uma capacidade entre 5 e 200 litros.":"Use a capacidade nominal indicada pelo fabricante."}</small></div>
      <button type="submit" className="secondary-button" disabled={valid===null}>Salvar capacidade</button>
    </form>
    {profile?.capacityOverride&&<button type="button" className="text-button" onClick={()=>{onOverride(null);setDraft("");}}>Restaurar capacidade automática</button>}
    <a className="tank-search" href={`https://www.google.com/search?q=${query}`} target="_blank" rel="noreferrer">Pesquisar manual ou ficha do meu carro ↗</a>
  </section>;
}
