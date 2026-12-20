import { useState } from "react";
import { fuelLabels } from "../utils/fuelCompatibility";
import { currency, positiveNumber } from "../utils/dashboard";
import "./PricePanel.css";

import { states } from "../data/states";

export default function PricePanel({ prices, collectionDate, status, selectedState, onSelectState, onRetry }) {
  const [fuel, setFuel] = useState("gasolina");
  const [query, setQuery] = useState("");
  const normalize = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const entries = Object.entries(states).filter(([uf, name]) => normalize(uf + " " + name).includes(normalize(query)));
  return <section className="price-panel">
    <h2>Preços por estado</h2>
    <p className="source-note">Escolha o estado usado nos cálculos.</p>
    <div className="field"><label htmlFor="panel-fuel">Combustível</label><select id="panel-fuel" value={fuel} onChange={(e) => setFuel(e.target.value)}>{Object.entries(fuelLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
    <div className="field"><label htmlFor="state-search">Buscar estado</label><input id="state-search" value={query} placeholder="Nome ou UF" onChange={(e) => setQuery(e.target.value)} /></div>
    {status === "loading" && <p role="status">Consultando preços…</p>}
    {status === "error" && <p className="fuel-warning">Não foi possível atualizar os dados. Os preços exibidos, quando presentes, são da última coleta salva. <button className="text-button" onClick={onRetry}>Tentar novamente</button></p>}
    <div className="state-price-list">
      {entries.map(([uf, name]) => {
        const price = positiveNumber(prices[fuel]?.[uf]);
        return <button className={`state-price-item ${uf === selectedState ? "highlight-state" : ""}`} key={uf} aria-pressed={uf === selectedState} onClick={() => onSelectState(uf)}>
          <span className="state-information"><strong>{uf.toUpperCase()}</strong><span>{name}</span></span><strong className="state-price">{price ? currency(price) : "—"}</strong>
        </button>;
      })}
      {!entries.length && <p>Nenhum estado encontrado.</p>}
    </div>
    <small>Coleta: {collectionDate || "indisponível"}</small>
  </section>;
}
