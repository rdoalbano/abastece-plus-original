import { currency, decimal } from "../utils/dashboard.js";
import FuelCostNotice from "./FuelCostNotice.jsx";
import "./Tank.css";

const marks=[{value:0,label:"E"},{value:25,label:"¼"},{value:50,label:"½"},{value:75,label:"¾"},{value:100,label:"F"}];
const litersText=value=>value==null?"—":`${decimal(value,1)} L`;
const kmText=value=>value==null?"—":`${decimal(value,1)} km`;

function Stat({label,value}){return <div className="tank-stat"><span>{label}</span><strong>{value}</strong></div>;}

export default function TankGauge({ vehicle, capacity, level, updatedAt, tank, onLevelChange, onVehicleSettings, onFill }) {
  if (!vehicle) return <section className="panel tank-gauge-panel"><h2>Nível de combustível</h2><p>Cadastre seu veículo para estimar o combustível que já existe no tanque.</p><button className="secondary-button" type="button" onClick={onVehicleSettings}>Cadastrar veículo</button></section>;
  const hasLevel=level!==null, pct=hasLevel?level:0;
  const date=updatedAt?new Date(updatedAt):null;
  const validDate=date&&!Number.isNaN(date.getTime());
  return <section className="panel tank-gauge-panel">
    <div className="tank-heading"><div><h2>Nível de combustível</h2><p>Ajuste conforme o marcador do painel do seu carro.</p></div><button className="text-button" type="button" onClick={onVehicleSettings}>Configurar tanque →</button></div>
    <div className="tank-gauge-grid">
      <div className="tank-control">
        <div className="tank-dial" role="img" aria-label={hasLevel?`Medidor de combustível: ${pct}%`:"Nível ainda não informado"} style={{"--sweep":`${pct*1.8}deg`,"--angle":`${pct*1.8-90}deg`}}>
          <div className="tank-arc"><div className="tank-arc-inner"/></div>
          {marks.map(({value,label})=><span key={value} className={`tank-mark tank-mark-${value}`}>{label}</span>)}
          {hasLevel && <div className="tank-needle"><span/></div>}
        </div>
        <div className="tank-dial-center"><small>NÍVEL ESTIMADO</small><strong>{hasLevel?`${pct}%`:"—"}</strong><span>{capacity?`Tanque de ${decimal(capacity.liters,Number.isInteger(capacity.liters)?0:1)} L`:"Capacidade não informada"}</span></div>
        <label htmlFor="tank-level-slider">Nível no painel (%)</label>
        <input type="range" id="tank-level-slider" min="0" max="100" step="5" value={pct} onChange={e=>onLevelChange(Number(e.target.value))} aria-valuetext={hasLevel?`${pct}%`:"Não informado"} />
        <div className="tank-level-buttons">{marks.map(({value,label})=><button key={value} type="button" className={`secondary-button ${hasLevel&&pct===value?"tank-active":""}`} aria-pressed={hasLevel&&pct===value} onClick={()=>onLevelChange(value)}>{value===0?"Vazio":value===100?"Cheio":label}</button>)}</div>
        <div className="tank-reading"><small>{hasLevel&&validDate?`Leitura salva em ${date.toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}`:"Nenhuma leitura informada."}</small>{hasLevel&&<button className="text-button" type="button" onClick={()=>onLevelChange(null)}>Limpar leitura</button>}</div>
      </div>
      <div className="tank-results" aria-live="polite">
        {!capacity && <div className="fuel-warning">Informe a capacidade do tanque em Meu veículo para calcular os litros. A porcentagem escolhida será preservada.</div>}
        <div className="tank-remaining"><span>Combustível restante</span><strong>{litersText(tank?.remaining)}</strong><div className="tank-fill-track"><div style={{width:pct+"%"}}/></div><small>{capacity?`Capacidade nominal: ${decimal(capacity.liters,1)} L`:"Capacidade desconhecida"}</small></div>
        <div className="tank-stat-grid">
          <Stat label="Litros para completar" value={litersText(tank?.missing)}/>
          <Stat label="Custo para completar" value={tank?.fillCost!=null?currency(tank.fillCost):"—"}/>
          <Stat label="Autonomia urbana atual" value={kmText(tank?.urban)}/>
          <Stat label="Autonomia rodoviária atual" value={kmText(tank?.road)}/>
        </div>
        {tank?.fillCost != null && <FuelCostNotice tank />}
        <button type="button" className="primary-button" disabled={tank?.fillCost==null||tank.missing<=0} onClick={()=>onFill(tank.fillCost)}>Simular tanque cheio</button>
      </div>
    </div>
    <p className="source-note">Estimativa linear do marcador, não uma medição do tanque. Atualize a leitura antes de viajar; não conte com a reserva como autonomia garantida nem force o abastecimento. A autonomia usa o consumo do combustível selecionado.</p>
  </section>;
}
