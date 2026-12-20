import {useEffect,useState} from "react";
import {apiRequest} from "../utils/api";
import {currency,decimal} from "../utils/dashboard";
import AppIcon from "./AppIcon";
import "./TripHistory.css";

export default function TripHistory({active,onPlan}){
  const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0),[result,setResult]=useState(null),[error,setError]=useState(""),[pending,setPending]=useState(null);
  const key=page+":"+refresh;
  const current=result?.key===key?result:null;
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    apiRequest("/api/trips?page="+page,{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setResult({key,data});
    }).catch(err=>{if(!controller.signal.aborted)setResult({key,error:err.message});});
    return ()=>controller.abort();
  },[active,page,key]);
  async function remove(trip){
    if(pending||!window.confirm("Excluir esta viagem do histórico?"))return;
    setPending(trip.id);setError("");
    try{
      await apiRequest("/api/trips/"+encodeURIComponent(trip.id),{method:"DELETE"});
      if(current?.data?.trips.length===1&&page>1)setPage(n=>n-1);
      setRefresh(n=>n+1);
    }catch(err){setError(err.message);}finally{setPending(null);}
  }
  return <section className="panel trip-history">
    <div className="trip-history-heading"><div><h2>Minhas viagens</h2><p>Planejamentos salvos na sua conta.</p></div><button className="primary-button" onClick={onPlan}>Planejar viagem</button></div>
    <p className="source-note">Os valores são estimativas do momento em que você salvou a viagem, não despesas efetivamente pagas.</p>
    {error&&<p className="fuel-warning" role="alert">{error}</p>}
    {!current?<p role="status">Carregando histórico…</p>:current.error?<p className="fuel-warning" role="alert">{current.error} <button className="text-button" onClick={()=>setRefresh(n=>n+1)}>Tentar novamente</button></p>:!current.data.trips.length?<div className="trip-history-empty"><AppIcon name="trip" size={36}/><strong>Nenhuma viagem salva</strong><p>Calcule uma rota e use “Salvar no histórico”.</p></div>:<>
      <div className="trip-history-list">{current.data.trips.map(t=><article key={t.id} className="trip-history-card">
        <div className="trip-history-meta"><time dateTime={t.createdAt}>{new Date(t.createdAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</time><span>{t.roundTrip?"Ida e volta":"Somente ida"}</span></div>
        <h3>{t.origin} <span className="accent">→</span> {t.destination}</h3>
        <p>{t.vehicle?`${t.vehicle.marca} ${t.vehicle.modelo} • ${t.vehicle.ano}`:"Veículo não informado"}</p>
        <div className="trip-history-metrics">
          <div><span>Distância total</span><strong>{decimal(t.distance,1)} km</strong></div>
          <div><span>Tempo</span><strong>{Math.floor(Math.round(t.duration)/60)}h {Math.round(t.duration)%60}min</strong></div>
          <div><span>Combustível</span><strong>{t.liters==null?"—":decimal(t.liters,2)+" L"}</strong></div>
          <div><span>Custo estimado</span><strong className="accent">{t.cost==null?"—":currency(t.cost)}</strong></div>
        </div>
        {t.fuel&&<small>{t.fuel} · {t.consumption==null?"Consumo não informado":decimal(t.consumption,2)+" km/L"} · {t.fuelPrice==null?"Preço não informado":currency(t.fuelPrice)+"/L"}</small>}
        <button className="text-button history-delete" onClick={()=>remove(t)} disabled={pending!==null}>{pending===t.id?"Excluindo…":"Excluir viagem"}</button>
      </article>)}</div>
      {(page>1||current.data.hasMore)&&<div className="community-pagination"><button className="secondary-button" disabled={page===1||pending!==null} onClick={()=>setPage(n=>n-1)}>Anterior</button><small>Página {page}</small><button className="secondary-button" disabled={!current.data.hasMore||pending!==null} onClick={()=>setPage(n=>n+1)}>Próxima</button></div>}
      <button className="text-button" onClick={()=>setRefresh(n=>n+1)}>Atualizar histórico</button>
    </>}
  </section>;
}
