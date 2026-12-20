import { lazy, Suspense, useEffect, useRef, useState, useMemo } from "react";

import PricePanel from "./components/PricePanel";
import { states } from "./data/states";
import VehicleSelector from "./components/VehicleSelector";
import FuelHistory from "./components/FuelHistory";
import Navigation from "./components/Navigation";
import TankCapacity from "./components/TankCapacity";
import TankGauge from "./components/TankGauge";
import FuelCostNotice from "./components/FuelCostNotice";
import { vehicleTankKey, levelNumber, resolveTankCapacity, estimateTank, simulateTankRefill } from "./utils/tank.js";
import { fuelLabels, getCompatibleFuels } from "./utils/fuelCompatibility.js";
import { apiRequest } from "./utils/api.js";
import { useServerPreferences } from "./utils/useServerPreferences.js";
import AccountPanel from "./components/AccountPanel";
import { positiveNumber, currency, decimal, localToday, summarizeMonth } from "./utils/dashboard.js";
import "./App.css";

const TripPlanner = lazy(() => import("./components/TripPlanner"));
const CommunityPrices = lazy(() => import("./components/CommunityPrices"));
const TripHistory = lazy(() => import("./components/TripHistory"));
const FeedbackReports = lazy(() => import("./components/FeedbackReports"));

const PRICE_CACHE_KEY = "abastece-plus:prices:v1";
const FUELS = Object.keys(fuelLabels);
const EMPTY_PROFILE = Object.freeze({});
const TITLES = { prices: "Visão geral", community: "Postos da comunidade", trip: "Planejador de viagens", trips: "Histórico de viagens", calculator: "Calculadora", vehicle: "Meu veículo", history: "Abastecimentos", reports: "Reports", account: "Minha conta" };

function readPriceCache() {
  try {
    const data = JSON.parse(localStorage.getItem(PRICE_CACHE_KEY));
    return data?.prices && typeof data.prices === "object" ? {...data,prices:Object.fromEntries(FUELS.filter(f=>data.prices[f]).map(f=>[f,data.prices[f]]))} : null;
  } catch { return null; }
}

function Screen({ active, children }) {
  return <div className="screen" hidden={!active}>{children}</div>;
}

function Metric({ label, value, detail }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function FuelSelect({ compatibleFuels, selectedFuel, onChange, id = "fuel-type" }) {
  return <div className="field">
    <label htmlFor={id}>Combustível</label>
    <select id={id} value={selectedFuel} disabled={!compatibleFuels.length} onChange={(e) => onChange(e.target.value)}>
      {!compatibleFuels.length && <option value="">Não suportado</option>}
      {compatibleFuels.map((fuel) => <option key={fuel} value={fuel}>{fuelLabels[fuel]}</option>)}
    </select>
  </div>;
}

function PriceDialog({ open, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className="price-drawer" onCancel={close} onClose={close} aria-label="Preços por estado" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div className="drawer-body">
      <button className="drawer-close" onClick={close} aria-label="Fechar painel de preços">×</button>
      {children}
    </div>
  </dialog>;
}

function App({user,initialData,onLogout,onDeleted}) {
  const [saved] = useState(initialData.preferences);
  const [cached] = useState(readPriceCache);
  const [activeTab, setActiveTab] = useState("prices");
  const [visited, setVisited] = useState(["prices"]);
  const [isPricePanelOpen, setIsPricePanelOpen] = useState(false);
  const [prices, setPrices] = useState(cached?.prices ?? {});
  const [collectionDate, setCollectionDate] = useState(cached?.collectionDate ?? "");
  const [priceStatus, setPriceStatus] = useState("loading");
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [state, setState] = useState(saved?.state && states[saved.state] ? saved.state : "ce");
  const [communityMunicipalityId, setCommunityMunicipalityId] = useState(saved?.communityMunicipalityId ?? null);
  const [selectedVehicle, setSelectedVehicle] = useState(saved?.selectedVehicle ?? null);
  const [amount, setAmount] = useState(saved?.amount ?? "");
  const [fuelPreference, setFuelPreference] = useState(saved?.fuelPreference ?? "gasolina");
  const [manualPrices, setManualPrices] = useState(saved?.manualPrices ?? {});
  const [manualConsumption, setManualConsumption] = useState(saved?.manualConsumption ?? {});
  const [legacyMatch, setLegacyMatch] = useState(null);
  const [resetKey, setResetKey] = useState(0);
  const [history, setHistory] = useState(initialData.history);
  const selectedVehicleId = selectedVehicle?.id;
  const [tankProfiles, setTankProfiles] = useState(saved?.tankProfiles ?? {});
  const tankKey = vehicleTankKey(selectedVehicle);
  const tankProfile = tankProfiles[tankKey] ?? EMPTY_PROFILE;

  // Recover specifications of old saved vehicles conservatively without replacing their IDs.
  useEffect(() => {
    if (!selectedVehicle || /^(local-|manual-)/.test(String(selectedVehicle.id))) return;
    const controller=new AbortController();
    apiRequest("/api/catalog/match",{method:"POST",body:{vehicle:selectedVehicle},signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setLegacyMatch({id:selectedVehicle.id,data});})
      .catch(()=>{if(!controller.signal.aborted)setLegacyMatch({id:selectedVehicle.id,data:null});});
    return ()=>controller.abort();
  }, [selectedVehicle]);

  function updateTankProfile(changes) {
    if (!tankKey) return;
    setTankProfiles(prev => ({ ...prev, [tankKey]: { ...prev[tankKey], ...changes } }));
  }

  function handleTabChange(tab) {
    setActiveTab(tab);
    setVisited((previous) => previous.includes(tab) ? previous : [...previous, tab]);
    setIsPricePanelOpen(false);
  }
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    return () => cancelAnimationFrame(frame);
  }, [activeTab]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("https://combustivelapi.com.br/api/precos/", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then((response) => {
        if (!response.ok) throw new Error("Preços indisponíveis");
        return response.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.error || !data.precos || typeof data.precos !== "object" || !Object.keys(data.precos).length) throw new Error("Dados inválidos");
        const snapshot = { prices: Object.fromEntries(FUELS.filter(f=>data.precos[f]).map(f=>[f,data.precos[f]])), collectionDate: data.data_coleta ?? "" };
        setPrices(snapshot.prices);
        setCollectionDate(snapshot.collectionDate);
        setPriceStatus("ready");
        try { localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(snapshot)); } catch { /* Não impede o uso. */ }
      })
      .catch(() => { if (!controller.signal.aborted) setPriceStatus("error"); });
    return () => controller.abort();
  }, [priceAttempt]);

  function refreshPrices() {
    setPriceStatus("loading");
    setPriceAttempt((n) => n + 1);
  }

  const compatibleFuels = getCompatibleFuels(selectedVehicle);
  const selectedFuel = compatibleFuels.includes(fuelPreference) ? fuelPreference : compatibleFuels[0] ?? "";
  function selectFuel(fuel) { setFuelPreference(fuel); }
  function handleVehicleSelect(vehicle) {
    setSelectedVehicle(vehicle);
    setLegacyMatch(null);
    const fuels = getCompatibleFuels(vehicle);
    setFuelPreference(previous=>fuels.includes(previous)?previous:fuels[0]??"");
  }
  function setManualPrice(value) {
    setManualPrices(previous=>({...previous,[selectedFuel]:value}));
  }
  const matched=legacyMatch?.id===selectedVehicleId?legacyMatch?.data:null;
  const localConsumption=selectedVehicle?.consumo_catalogo??matched?.consumo_catalogo;
  const manualKey=JSON.stringify([selectedVehicleId,selectedFuel]);
  const manualEntry=manualConsumption[manualKey]??{};
  const manualUrban=positiveNumber(manualEntry.urban),manualRoad=positiveNumber(manualEntry.road);
  const hasManual=Boolean(selectedVehicle&&selectedFuel&&manualUrban&&manualRoad);
  const catalogUrban=positiveNumber(localConsumption?.urbano),catalogRoad=positiveNumber(localConsumption?.rodoviario);
  const vehicleData=hasManual?{consumoUrbano:manualUrban,consumoRodoviario:manualRoad,fonte:"Consumo informado por você"}
    :selectedFuel&&catalogUrban&&catalogRoad?{consumoUrbano:catalogUrban,consumoRodoviario:catalogRoad,fonte:localConsumption.fonte,url:localConsumption.url}:null;
  const urbanConsumption=vehicleData?.consumoUrbano??null;
  const roadConsumption=vehicleData?.consumoRodoviario??null;
  const averagePrice = positiveNumber(prices[selectedFuel]?.[state]);
  const manualPriceInput = String(manualPrices[selectedFuel] ?? "").trim();
  const manualPrice = positiveNumber(manualPriceInput);
  const fuelPrice = selectedFuel ? (manualPriceInput ? manualPrice : averagePrice) : null;
  const liquidTank = Boolean(selectedVehicle && compatibleFuels.length);
  const tankVehicle=useMemo(()=>selectedVehicle?{
    ...selectedVehicle,
    ...(matched&&(!selectedVehicle.capacidade_tanque_litros||["manual","reference"].includes(selectedVehicle.fonte_capacidade_tanque?.kind))?{
      capacidade_tanque_litros:matched.capacidade_tanque_litros,fonte_capacidade_tanque:matched.fonte_capacidade_tanque
    }:{})
  }:null,[selectedVehicle,matched]);
  const tankCapacity=useMemo(()=>liquidTank?resolveTankCapacity(tankProfile,tankVehicle):null,[liquidTank,tankProfile,tankVehicle]);
  // Keep base specifications separate from manual overrides, so restoration is reliable.
  const enrichedVehicle=useMemo(()=>selectedVehicle?{
    ...tankVehicle,
    ...(localConsumption?{consumo_catalogo:localConsumption}:{}),
  }:null,[selectedVehicle,tankVehicle,localConsumption]);
  const {status:saveStatus,flush}=useServerPreferences({selectedVehicle:enrichedVehicle,amount,fuelPreference:selectedFuel,state,communityMunicipalityId,manualPrices,manualConsumption,tankProfiles},initialData.preferencesRevision??0);

  const tankLevel = levelNumber(tankProfile.level);
  const tank = liquidTank ? estimateTank(tankCapacity?.liters, tankLevel, fuelPrice, urbanConsumption, roadConsumption) : null;
  const amountNumber = positiveNumber(amount);
  const requestedLiters = fuelPrice && amountNumber ? amountNumber / fuelPrice : null;
  const refill = simulateTankRefill(tank, requestedLiters, fuelPrice, urbanConsumption, roadConsumption);
  const liters = refill ? refill.added : requestedLiters;
  const urbanRange = liters != null && urbanConsumption ? liters * urbanConsumption : null;
  const roadRange = liters != null && roadConsumption ? liters * roadConsumption : null;
  const monthly = summarizeMonth(history, localToday().slice(0, 7));
  const priceNote = priceStatus === "loading" ? "Consultando médias estaduais…" : priceStatus === "error" ? (Object.keys(prices).length ? "Sem conexão com a API. Exibindo a última coleta salva." : "API indisponível. Informe o preço na calculadora.") : "Médias estaduais • CombustívelAPI";

  function resetPreferences() {
    if (!window.confirm("Redefinir veículo, preferências, leituras do tanque e valores manuais? O histórico será preservado.")) return;
    setSelectedVehicle(null); setAmount(""); setFuelPreference("gasolina"); setState("ce");
    setManualPrices({}); setManualConsumption({}); setLegacyMatch(null); setTankProfiles({});
    setResetKey((n) => n + 1);
  }

  const fuelSelect = (id) => <FuelSelect id={id} compatibleFuels={compatibleFuels} selectedFuel={selectedFuel} onChange={selectFuel} />;
  const priceField = (id) => <div className="field">
    <label htmlFor={id}>Preço por litro (R$)</label>
    <input id={id} inputMode="decimal" value={manualPrices[selectedFuel] ?? ""} disabled={!selectedFuel}
      placeholder={averagePrice ? decimal(averagePrice, 2) : "Ex.: 6,19"} onChange={(e) => setManualPrice(e.target.value)} />
    <small>{manualPrice ? "Preço personalizado em uso." : manualPriceInput ? "Informe um preço positivo válido." : averagePrice ? `Média de ${states[state]} aplicada se o campo estiver vazio.` : "Informe o valor pago no seu posto."}</small>
    {manualPrices[selectedFuel] && <button className="text-button" onClick={() => setManualPrice("")}>Usar média da API</button>}
  </div>;

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="brand" onClick={() => handleTabChange("prices")} aria-label="Abastece+ início">
          <span className="brand-mark" aria-hidden="true">A<span>+</span></span>
          <span>Abastece<span className="accent">+</span><small>GESTÃO DE COMBUSTÍVEL</small></span>
        </button>
        <Navigation activeTab={activeTab} onTabChange={handleTabChange} />
        <div className="sidebar-footer"><span className="status-dot" /> Conta: {user.username}</div>
      </aside>
      <div className="workspace">
        <header className="header">
          <div><p className="mobile-brand">Abastece<span className="accent">+</span></p><h1>{TITLES[activeTab]}</h1></div>
          <div className="header-actions"><button className="header-action" onClick={() => handleTabChange("history")}>+ Registrar <span className="desktop-label">abastecimento</span></button><button className="secondary-button account-trigger" onClick={()=>handleTabChange("account")} aria-label="Minha conta">Conta</button></div>
        </header>
        <main>
          <div className="save-indicator" data-status={saveStatus.kind} role="status"><span className="status-dot"/>{saveStatus.kind==="saving"?"Salvando alterações…":saveStatus.kind==="error"?"Alterações não salvas":"Dados vinculados à sua conta"}</div>
          {saveStatus.kind==="error"&&<div className="save-alert" role="alert"><span>{saveStatus.message}</span>{saveStatus.conflict?<button className="secondary-button" onClick={()=>{if(window.confirm("Recarregar a conta e descartar alterações não salvas?"))window.location.reload();}}>Recarregar conta</button>:<button className="secondary-button" onClick={()=>flush().catch(()=>{})}>Tentar salvar novamente</button>}</div>}
          <Screen active={activeTab === "prices"}>
            <div className="overview-banner">
              <div><h2>Controle seus gastos.<br/>Planeje sua próxima viagem.</h2>
                <button className="primary-button" onClick={() => handleTabChange("trip")}>Planejar viagem <span aria-hidden="true">→</span></button>
              </div>
              <div className="overview-car"><span>MEU VEÍCULO</span>
                <strong>{selectedVehicle ? `${selectedVehicle.marca} ${selectedVehicle.modelo}` : "Nenhum veículo cadastrado"}</strong>
                <small>{selectedVehicle ? [selectedVehicle.ano, selectedVehicle.motor].filter(Boolean).join(" · ") : "Cadastre seu carro para estimar a autonomia."}</small>
                {liquidTank && <small>{tankCapacity ? `Tanque: ${decimal(tankCapacity.liters, 1)} L` : "Capacidade não confirmada"}{tank ? ` · ${decimal(tank.remaining, 1)} L restantes (estimativa)` : ""}</small>}
                <button className="secondary-button" onClick={() => handleTabChange("vehicle")}>{selectedVehicle ? "Ver veículo" : "Cadastrar veículo"}</button>
              </div>
            </div>
            <section className="dashboard-section">
              <div className="section-header"><div><h2>Preços médios</h2><p>{priceNote}</p></div>
                <div className="state-control"><label htmlFor="dashboard-state">Estado</label><select id="dashboard-state" value={state} onChange={(e) => setState(e.target.value)}>{Object.entries(states).map(([uf, name]) => <option value={uf} key={uf}>{name}</option>)}</select></div>
              </div>
              <div className="price-grid">
                {FUELS.map((fuel) => {
                  const price = positiveNumber(prices[fuel]?.[state]);
                  return <article className="price-card" key={fuel}>
                    <div className="price-card-top"><span>{fuelLabels[fuel]}</span><span className={`fuel-symbol ${fuel}`} aria-hidden="true">▦</span></div>
                    <strong className="price-value">{price ? currency(price) : "—"} {price && <small>/ L</small>}</strong>
                    <span className="price-source">{price ? states[state] : priceStatus === "loading" ? "Consultando…" : "Sem preço na API"}</span>
                  </article>;
                })}
              </div>
              <div className="section-footer"><small>{collectionDate ? `Coleta: ${collectionDate}` : "Data da coleta indisponível"}</small><div className="button-group"><button className="text-button" disabled={priceStatus === "loading"} onClick={refreshPrices}>Atualizar</button><button className="secondary-button" onClick={() => setIsPricePanelOpen(true)}>Preços por estado →</button><button className="secondary-button" onClick={() => handleTabChange("community")}>Postos da cidade →</button></div></div>
            </section>
            <section className="dashboard-section"><div className="section-header"><div><h2>Este mês</h2><p>Abastecimentos dos combustíveis disponíveis</p></div><button className="text-button" onClick={() => handleTabChange("history")}>Ver histórico →</button></div>
              <div className="metric-grid three"><Metric label="Total gasto" value={currency(monthly.spent)} /><Metric label="Litros abastecidos" value={`${decimal(monthly.liters, 2)} L`} /><Metric label="Abastecimentos" value={monthly.count} /></div>
            </section>
            <section className="dashboard-section"><div className="section-header"><div><h2>Autonomia e consumo</h2><p>{vehicleData?.fonte ?? "Configure o veículo e o combustível para calcular"}</p></div><button className="text-button" onClick={() => handleTabChange("calculator")}>Calcular →</button></div>
              <div className="metric-grid"><Metric label="Consumo urbano" value={urbanConsumption ? `${decimal(urbanConsumption)} km/L` : "—"} /><Metric label="Consumo rodoviário" value={roadConsumption ? `${decimal(roadConsumption)} km/L` : "—"} /></div>
            </section>
          </Screen>
          {visited.includes("community") && <Screen active={activeTab === "community"}>
            <Suspense fallback={<section className="panel" role="status">Carregando postos…</section>}>
              <CommunityPrices active={activeTab === "community"} municipalityId={communityMunicipalityId} onMunicipalityChange={setCommunityMunicipalityId} defaultUF={state} compatibleFuels={compatibleFuels} onApply={report=>{setFuelPreference(report.fuel);setManualPrices(previous=>({...previous,[report.fuel]:(report.priceCents/100).toFixed(2).replace(".",",")}));handleTabChange("trip");}} />
            </Suspense>
          </Screen>}
          {visited.includes("trip") && <Screen active={activeTab === "trip"}>
            <section className="trip-settings panel"><div><h2>Dados da viagem</h2><p>{selectedVehicle ? `${selectedVehicle.marca} ${selectedVehicle.modelo} · ${roadConsumption ? decimal(roadConsumption) + " km/L" : "Consumo não definido"}` : "Cadastre o veículo para estimar gastos."}</p><button className="text-button" onClick={() => handleTabChange("vehicle")}>Configurar veículo →</button></div>{fuelSelect("trip-fuel")}{priceField("trip-price")}</section>
            <Suspense fallback={<section className="panel" role="status">Carregando mapa…</section>}><TripPlanner active={activeTab === "trip"} selectedVehicle={enrichedVehicle} tank={tank} onTankSettings={() => handleTabChange("calculator")} roadConsumption={roadConsumption} fuelPrice={fuelPrice} selectedFuel={selectedFuel} priceSource={manualPrice ? "preço informado" : `preço médio de ${states[state]}`} /></Suspense>
          </Screen>}
          <Screen active={activeTab === "calculator"}>
            {(!selectedVehicle || liquidTank) && <TankGauge vehicle={enrichedVehicle} capacity={tankCapacity} level={tankLevel} updatedAt={tankProfile.updatedAt} tank={tank} onLevelChange={level => updateTankProfile({level, updatedAt: level === null ? null : new Date().toISOString()})} onVehicleSettings={() => handleTabChange("vehicle")} onFill={cost => setAmount(cost.toFixed(2))}/>}
            {selectedVehicle && !liquidTank && <section className="panel"><h2>Nível de combustível</h2><p>O medidor é aplicável a veículos com combustível líquido compatível.</p></section>}
            <div className="split-layout">
              <section className="panel calculator">
                <h2>Simular abastecimento</h2><p>{selectedVehicle ? `${selectedVehicle.marca} ${selectedVehicle.modelo}` : "Cadastre seu veículo para estimar autonomia."}</p>
                {fuelSelect("calculator-fuel")}{priceField("calculator-price")}
                <div className="field"><label htmlFor="amount">Valor a abastecer (R$)</label><input id="amount" inputMode="decimal" placeholder="100,00" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!selectedFuel}/></div>
                <div className="quick-values">{[50, 100, 150, 200].map((value) => <button className="secondary-button" disabled={!selectedFuel} key={value} onClick={() => setAmount(String(value))}>R$ {value}</button>)}</div>
                <p className="source-note">Preço aplicado: {fuelPrice ? `${currency(fuelPrice)}/L` : "indisponível"}</p>
              </section>
              <section className="panel result-panel"><h2>Resultado da simulação</h2><div className="result-main"><span>Combustível a adicionar</span><strong>{liters != null ? decimal(liters, 2) : "—"} <small>L</small></strong></div>
                <div className="metric-grid"><Metric label={tank ? "Autonomia urbana adicional" : "Autonomia urbana"} value={urbanRange != null ? `${decimal(urbanRange)} km` : "—"} /><Metric label={tank ? "Autonomia rodoviária adicional" : "Autonomia rodoviária"} value={roadRange != null ? `${decimal(roadRange)} km` : "—"} /></div>
                {!refill && liters != null && <FuelCostNotice tank />}
                {refill && <div className="tank-refill-summary">
                  <h3>Após o abastecimento simulado</h3>
                  <div className="metric-grid"><Metric label="Total no tanque" value={`${decimal(refill.total, 2)} L`} detail={`${decimal(refill.total / tank.capacity * 100, 1)}% da capacidade`}/><Metric label="Custo estimado" value={currency(refill.cost)}/><Metric label="Autonomia urbana total" value={refill.urban != null ? `${decimal(refill.urban)} km` : "—"}/><Metric label="Autonomia rodoviária total" value={refill.road != null ? `${decimal(refill.road)} km` : "—"}/></div>
                  <FuelCostNotice tank />
                  {refill.overflow > 0.01 && <p className="fuel-warning">O valor informado ultrapassa o espaço disponível. A simulação foi limitada à capacidade nominal. Valor não utilizado: {currency(refill.overflow * fuelPrice)}.</p>}
                  <p className="source-note">A simulação não modifica a leitura salva. Atualize o nível após abastecer de verdade.</p>
                </div>}
                <p className="source-note">{vehicleData ? `Fonte de consumo: ${vehicleData.fonte}. Autonomia estimada, sujeita às condições de condução.` : "Configure o consumo na tela Meu veículo."}</p>
              </section>
            </div>
          </Screen>
          <Screen active={activeTab === "vehicle"}>
            <div className="split-layout">
              <VehicleSelector key={resetKey} confirmedVehicle={enrichedVehicle} onVehicleSelect={handleVehicleSelect} />
              {selectedVehicle && <section className="panel vehicle-info-card">
                <h2>Consumo do veículo</h2>{fuelSelect("vehicle-fuel")}
                {vehicleData ? <><div className="metric-grid"><Metric label="Urbano" value={`${decimal(urbanConsumption)} km/L`} /><Metric label="Rodoviário" value={`${decimal(roadConsumption)} km/L`} /></div>
                  <p className="source-note">Fonte: {vehicleData.url?<a href={vehicleData.url} target="_blank" rel="noreferrer">{vehicleData.fonte}</a>:vehicleData.fonte}</p>
                  {selectedVehicle.ano_referencia&&!hasManual&&<p className="fuel-warning">Consumo de referência PBEV {selectedVehicle.edicaoPBEV}; ano-modelo informado por você, não confirmado pela tabela.</p>}
                </>: <p className="fuel-warning">Consumo automático indisponível para esta versão. Informe os valores abaixo.</p>}
                {selectedFuel && <div className="manual-consumption">
                  <h3>Consumo personalizado</h3><p>Opcional. Preencha os dois campos para usar o consumo real do seu carro.</p>
                  <div className="metric-grid"><div className="field"><label htmlFor="manual-urban">Urbano (km/L)</label><input id="manual-urban" inputMode="decimal" placeholder="10,0" value={manualEntry.urban ?? ""} onChange={(e) => setManualConsumption((prev) => ({...prev, [manualKey]: {...prev[manualKey], urban: e.target.value}}))} /></div><div className="field"><label htmlFor="manual-road">Rodoviário (km/L)</label><input id="manual-road" inputMode="decimal" placeholder="12,0" value={manualEntry.road ?? ""} onChange={(e) => setManualConsumption((prev) => ({...prev, [manualKey]: {...prev[manualKey], road: e.target.value}}))} /></div></div>
                  {(manualEntry.urban || manualEntry.road) && <button className="text-button" onClick={() => setManualConsumption((prev) => {const next = {...prev}; delete next[manualKey]; return next;})}>Restaurar consumo automático</button>}
                </div>}
              </section>}
            </div>
            {liquidTank && <TankCapacity key={tankKey} vehicle={enrichedVehicle} capacity={tankCapacity} profile={tankProfile} onOverride={capacityOverride => updateTankProfile({capacityOverride})}/>}
            <button className="secondary-button reset-button" onClick={resetPreferences}>Redefinir preferências</button>
          </Screen>
          <Screen active={activeTab === "history"}><FuelHistory key={`${selectedVehicleId ?? "no-vehicle"}:${selectedFuel}`} selectedVehicle={enrichedVehicle} selectedFuel={selectedFuel} history={history} legacyBreaks={initialData.legacyBreaks??[]} onHistoryChange={setHistory} /></Screen>
          {visited.includes("trips") && <Screen active={activeTab === "trips"}><Suspense fallback={<section className="panel" role="status">Carregando viagens…</section>}><TripHistory active={activeTab === "trips"} onPlan={()=>handleTabChange("trip")}/></Suspense></Screen>}
          {visited.includes("reports") && <Screen active={activeTab === "reports"}>
            <Suspense fallback={<section className="panel" role="status">Carregando reports…</section>}>
              <FeedbackReports active={activeTab === "reports"} />
            </Suspense>
          </Screen>}
          {activeTab==="account"&&<Screen active><AccountPanel user={user} flush={flush} onLogout={onLogout} onDeleted={onDeleted}/></Screen>}
        </main>
        <footer className="workspace-footer">Abastece+ · Preços comunitários informados por motoristas; médias e autonomia são estimativas.</footer>
      </div>
      <PriceDialog open={isPricePanelOpen} close={() => setIsPricePanelOpen(false)}>
        <PricePanel prices={prices} collectionDate={collectionDate} status={priceStatus} selectedState={state} onSelectState={setState} onRetry={refreshPrices} />
      </PriceDialog>
    </div>
  );
}

export default App;
