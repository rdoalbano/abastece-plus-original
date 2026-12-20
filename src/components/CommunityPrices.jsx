import { useEffect, useRef, useState } from "react";
import { states } from "../data/states";
import { municipalitiesIn, municipalityById } from "../data/municipalities";
import { apiRequest } from "../utils/api";
import { currency } from "../utils/dashboard";
import { normalizeText } from "../utils/fuelCompatibility";
import { parsePriceCents, communityPriceAge, isCommunityPriceOld } from "../utils/communityPrices";
import AppIcon from "./AppIcon";
import "./CommunityPrices.css";

function PriceCard({ report, pending, onDelete, onApply, canApply, ranking }) {
  const old = isCommunityPriceOld(report.updatedAt);
  return (
    <article className="community-price-card">
      <div className="community-station-icon" aria-hidden="true">{ranking ? <strong>#{report.rank}</strong> : <AppIcon name="stations" size={21} />}</div>
      <div className="community-report-info">
        <h3>{report.stationName}</h3>
        {report.reference && <span className="community-reference">{report.reference}</span>}
        <div className="community-report-meta">
          <time dateTime={report.updatedAt} title={new Date(report.updatedAt).toLocaleString("pt-BR")}>
            {communityPriceAge(report.updatedAt)}
          </time>
          {old && <span className="community-old">· Antigo</span>}
          {report.mine && <span className="community-mine">· Você</span>}
        </div>
      </div>
      <div className="community-report-value">
        <strong>{currency(report.priceCents / 100)}</strong>
        <span>/ litro</span>
        {canApply && <button type="button" className="text-button" onClick={()=>onApply(report)} disabled={pending}>Aplicar à viagem</button>}
        {report.mine && (
          <button type="button" className="community-remove" disabled={pending} onClick={() => onDelete(report)}
            aria-label={`Excluir minha publicação: ${report.stationName}`}>Excluir</button>
        )}
      </div>
    </article>
  );
}

export default function CommunityPrices({ active, municipalityId, onMunicipalityChange, defaultUF, compatibleFuels, onApply }) {
  const initialLocation = municipalityById(municipalityId);
  const [uf, setUF] = useState(initialLocation?.uf ?? (defaultUF && defaultUF !== "br" ? defaultUF : "ce"));
  const [cityQuery, setCityQuery] = useState(initialLocation?.name ?? "");
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [stationName, setStationName] = useState("");
  const [reference, setReference] = useState("");
  const [price, setPrice] = useState("");
  const [sort, setSort] = useState("ranking");
  const [fuel,setFuel]=useState("gasolina");
  const canApply=compatibleFuels.includes(fuel);
  const [locating,setLocating]=useState(false);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(null);
  const posting = useRef(false);
  const city = municipalityById(municipalityId);
  const cities = municipalitiesIn(uf);
  const requestKey = `${municipalityId}:${fuel}:${sort}:${page}:${refresh}`;
  const current = result?.key === requestKey ? result : null;
  const priceCents = parsePriceCents(price);
  const valid = !!city && stationName.trim().length >= 2 && priceCents !== null;

  useEffect(() => {
    if (!active || !municipalityId) return;
    const controller = new AbortController();
    let running = false;
    async function load() {
      if (running) return;
      running = true;
      try {
        const params = new URLSearchParams({ municipalityId: String(municipalityId), fuel, sort, page: String(page) });
        const data = await apiRequest(sort==="ranking"?`/api/community/ranking?municipalityId=${municipalityId}&fuel=${fuel}`:`/api/community/prices?${params}`, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ key: requestKey, data, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => ({
          key: requestKey,
          data: previous?.key === requestKey ? previous.data : null,
          error: error.message,
        }));
      } finally {
        running = false;
      }
    }
    load();
    // Atualiza só enquanto a aba está aberta; não depende de serviços externos.
    const timer = setInterval(load, 30000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [active, municipalityId, fuel, sort, page, requestKey]);

  async function locateCity(){
    if(!navigator.geolocation){setMessage({kind:"error",text:"Localização não disponível. Selecione a cidade manualmente."});return;}
    setLocating(true);setMessage(null);
    try{
      const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:12000,maximumAge:60000}));
      const {latitude,longitude,accuracy}=position.coords;
      if(!Number.isFinite(accuracy)||accuracy>5000)throw new Error("GPS impreciso. Selecione o município manualmente.");
      const data=await apiRequest(`/api/reverse-geocode?latitude=${latitude}&longitude=${longitude}`);
      const region=normalizeText(data.region??"");
      const matchedUF=Object.keys(states).find(key=>key!=="br"&&(normalizeText(key)===region||normalizeText(states[key])===region));
      const match=matchedUF&&municipalitiesIn(matchedUF).find(([,name])=>normalizeText(name)===normalizeText(data.locality??""));
      if(!match)throw new Error("Não foi possível confirmar o município. Escolha-o manualmente.");
      clearDraft();setPublicationOpen(false);setUF(matchedUF);setCityQuery(match[1]);onMunicipalityChange(match[0]);setPage(1);
      setMessage({kind:"success",text:`Ranking de ${match[1]} selecionado pelo GPS. Confira o município.`});
    }catch(error){setMessage({kind:"error",text:error.message||"Não foi possível localizar sua região. Selecione a cidade manualmente."});}
    finally{setLocating(false);}
  }
  function clearDraft() {
    setStationName("");
    setReference("");
    setPrice("");
  }
  function changeUF(value) {
    clearDraft();
    setPublicationOpen(false);
    setUF(value);
    setCityQuery("");
    onMunicipalityChange(null);
    setPage(1);
    setMessage(null);
  }
  function changeCity(value) {
    setCityQuery(value);
    const match = cities.find(([, name]) => normalizeText(name) === normalizeText(value));
    if ((match?.[0] ?? null) !== municipalityId) {
      clearDraft();
      setPublicationOpen(false);
    }
    onMunicipalityChange(match?.[0] ?? null);
    setPage(1);
    setMessage(null);
  }
  function changeSort(value) {
    setSort(value);
    setPage(1);
  }
  async function publish(event) {
    event.preventDefault();
    if (!valid || posting.current) return;
    posting.current = true;
    setPending(true);
    setMessage(null);
    try {
      const data = await apiRequest("/api/community/prices", {
        method: "POST", body: { municipalityId: city.id, fuel, stationName, reference, priceCents },
      });
      clearDraft();
      setPublicationOpen(false);
      setMessage({ kind: "success", text: data.updated ? "Seu preço foi atualizado!" : "Preço compartilhado com a comunidade!" });
      setSort("ranking");
      setPage(1);
      setRefresh(n => n + 1);
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    } finally {
      posting.current = false;
      setPending(false);
    }
  }
  async function remove(report) {
    if (posting.current || !window.confirm(`Excluir sua publicação de ${report.stationName}?`)) return;
    posting.current = true;
    setPending(true);
    setMessage(null);
    try {
      await apiRequest(`/api/community/prices/${encodeURIComponent(report.id)}`, { method: "DELETE" });
      setMessage({ kind: "success", text: "Sua publicação foi excluída." });
      setRefresh(n => n + 1);
      setPage(1);
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    } finally {
      posting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="community-page">
      <section className="panel community-publish">
        <div className="community-panel-header">
          <div className="community-heading-icon"><AppIcon name="stations" size={24} /></div>
          <div className="community-location-heading"><h2>Local da comunidade</h2><p>Consulte e compartilhe preços de gasolina comum ou diesel.</p></div>
          <button type="button" className="primary-button community-add" aria-expanded={publicationOpen}
            disabled={!city || pending} onClick={() => { setPublicationOpen(open => !open); setMessage(null); }}>
            {publicationOpen ? "Fechar" : "+ Adicionar preço"}
          </button>
        </div>
        <div className="community-location">
          <div className="field"><label htmlFor="community-uf">UF</label>
            <select id="community-uf" value={uf} onChange={e => changeUF(e.target.value)} disabled={pending||locating}>
              {Object.keys(states).filter(key => key !== "br").map(key => <option key={key} value={key}>{key.toUpperCase()}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="community-city">Município</label>
            <input id="community-city" list="community-municipalities" value={cityQuery} onChange={e => changeCity(e.target.value)}
              onBlur={() => { if (city) setCityQuery(city.name); }}
              placeholder="Digite ou selecione a cidade" maxLength={100} disabled={pending||locating} autoComplete="off" />
            <datalist id="community-municipalities">{cities.map(([id, name]) => <option key={id} value={name} />)}</datalist>
            {cityQuery && !city && <small>Selecione um município da lista.</small>}
          </div>
        </div>
        <div className="field"><label htmlFor="community-fuel">Combustível</label><select id="community-fuel" value={fuel} disabled={pending||locating} onChange={event=>{setFuel(event.target.value);clearDraft();setPublicationOpen(false);setPage(1);setMessage(null);}}><option value="gasolina">Gasolina comum</option><option value="diesel">Diesel (tipo não especificado)</option></select></div>
        <button type="button" className="secondary-button" onClick={locateCity} disabled={locating||pending}>{locating?"Localizando…":"◎ Usar minha localização"}</button>
        <p className="source-note">O GPS envia as coordenadas ao serviço de geocodificação para identificar o município. Você também pode selecionar manualmente.</p>
        {publicationOpen && city && <>
        <form className="community-form" onSubmit={publish}>
          <div className="field community-station-field">
            <label htmlFor="community-station">Nome do posto</label>
            <input id="community-station" value={stationName} onChange={e => setStationName(e.target.value)} placeholder="Ex.: Posto Avenida" minLength={2} maxLength={100} required disabled={pending} />
          </div>
          <div className="field community-price-field">
            <label htmlFor="community-price">{fuel==="gasolina"?"Gasolina":"Diesel"} (R$/L)</label>
            <input id="community-price" value={price} onChange={e => setPrice(e.target.value)} placeholder="6,19" inputMode="decimal" maxLength={5} required disabled={pending}
              aria-invalid={price !== "" && priceCents === null} />
            {price !== "" && priceCents === null && <small>Use um valor de 1,00 a 30,00.</small>}
          </div>
          <div className="field community-reference-field">
            <label htmlFor="community-reference">Bairro ou referência <small>(opcional)</small></label>
            <input id="community-reference" value={reference} onChange={e => setReference(e.target.value)} placeholder="Ex.: Centro, na avenida principal" maxLength={100} disabled={pending} />
          </div>
          <button type="submit" className="primary-button community-submit" disabled={!valid || pending}>{pending ? "Aguarde…" : "Publicar preço"}</button>
        </form>
        <p className="community-privacy-note">Sua publicação não mostra seu usuário. Evite dados pessoais. Repetir o mesmo posto e referência atualiza seu preço.</p>
        </>}
        {message && <p className={message.kind === "error" ? "fuel-warning" : "fuel-compatible"} role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}
      </section>

      <section className="panel community-feed" aria-label="Preços da comunidade">
        <div className="community-feed-heading">
          <div>
            <h2>{city ? `${sort==="ranking"?"Ranking de postos":"Postos"} em ${city.name}` : "Postos da comunidade"}</h2>
            <p>{city ? `${city.uf.toUpperCase()} · Publicações dos últimos 7 dias` : "Selecione a cidade para ver os preços compartilhados."}</p>
          </div>
          {city && <button type="button" className="secondary-button community-refresh" onClick={() => setRefresh(n => n + 1)} disabled={pending || !current}>↻ Atualizar</button>}
        </div>
        {city && <div className="community-feed-toolbar">
          <div className="community-sort" aria-label="Ordenação das publicações">
            <button type="button" className={sort === "ranking" ? "selected" : ""} aria-pressed={sort === "ranking"} onClick={() => changeSort("ranking")}>Ranking</button>
            <button type="button" className={sort === "recent" ? "selected" : ""} aria-pressed={sort === "recent"} onClick={() => changeSort("recent")}>Mais recentes</button>
            <button type="button" className={sort === "price" ? "selected" : ""} aria-pressed={sort === "price"} onClick={() => changeSort("price")}>Menor preço</button>
          </div>
          <span className="community-feed-fuel"><AppIcon name="history" size={16} /> {fuel==="gasolina"?"Gasolina comum":"Diesel"}</span>
        </div>}
        {!city ? <div className="community-empty"><AppIcon name="stations" size={34} /><strong>Escolha seu município</strong></div>
          : !current ? <div className="community-empty" role="status">Carregando publicações…</div>
          : <>
            {current.error && <div className="fuel-warning" role="alert">{current.error} <button type="button" className="text-button" onClick={() => setRefresh(n => n + 1)}>Tentar de novo</button></div>}
            {current.data?.reports.length > 0 ?
              <div className="community-price-grid">{current.data.reports.map(report => <PriceCard key={report.id} report={report} pending={pending} onDelete={remove} ranking={sort==="ranking"} onApply={onApply} canApply={canApply} />)}</div>
              : current.data && <div className="community-empty"><AppIcon name="stations" size={34} /><strong>Nenhuma publicação nesta página.</strong><span>{page === 1 ? "Seja o primeiro a compartilhar um preço nesta cidade." : "Volte à página anterior."}</span></div>}
            {current.data && (page > 1 || current.data.hasMore) && <div className="community-pagination">
              <button className="secondary-button" type="button" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Anterior</button>
              <small>Página {page}</small>
              <button className="secondary-button" type="button" disabled={!current.data.hasMore} onClick={() => setPage(n => n + 1)}>Próxima</button>
            </div>}
          </>}
        {city && sort==="ranking" && <p className="source-note">Até 20 preços recentes, ordenados do menor ao maior. Para posto com a mesma referência informada, vale o relato mais recente. Sem referência, relatos podem repetir um estabelecimento.</p>}
        {city && !canApply && <p className="source-note">Selecione um veículo compatível com este combustível para aplicar um preço à viagem.</p>}
        {city && <p className="source-note community-feed-note">Preços informados por motoristas, não verificados pelo posto. Confirme o valor antes de abastecer.</p>}
      </section>
    </div>
  );
}
