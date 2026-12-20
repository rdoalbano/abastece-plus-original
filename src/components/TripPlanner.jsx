import { useEffect, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Popup,
  useMap,
} from "react-leaflet";

import "leaflet/dist/leaflet.css";
import "./TripPlanner.css";
import { estimateTripTopUp } from "../utils/tank.js";
import { currency, decimal } from "../utils/dashboard.js";
import FuelCostNotice from "./FuelCostNotice.jsx";
import { apiRequest } from "../utils/api";

// Componente de pesquisa de endereços
function AddressSearch({
  id,
  label,
  placeholder,
  onSelect,
  onGpsSelect,
  onGpsLoading,
}) {
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [gpsWarning, setGpsWarning] = useState("");
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (gpsLoading || text.trim().length < 3 || selectedLocation) {
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(
          `/api/geocode?text=${encodeURIComponent(text)}`,
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          },
        );

        if (!response.ok) {
          throw new Error("Erro ao buscar endereços");
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setSuggestions(Array.isArray(data) ? data : []);
          if (!Array.isArray(data) || !data.length)
            setError("Nenhum endereço encontrado. Tente outra busca.");
        }
      } catch {
        if (!controller.signal.aborted) {
          setError("Não foi possível buscar endereços.");
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 600);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, selectedLocation, gpsLoading]);

  function handleChange(event) {
    setGpsError("");
    setGpsWarning("");
    setLoading(false);
    setText(event.target.value);
    setSelectedLocation(null);
    setSuggestions([]);
    setError("");
    onSelect(null);
  }

  function handleSelect(location) {
    setText(location.label);
    setSelectedLocation(location);
    setSuggestions([]);
    setLoading(false);
    onSelect(location);
  }

  async function handleGps() {
    setGpsError("");
    setGpsWarning("");
    if (!navigator.geolocation) {
      setGpsError("Localização não disponível neste navegador.");
      return;
    }
    setLoading(false);
    setGpsLoading(true);
    onGpsLoading?.(true);
    setSuggestions([]);
    setError("");
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      });
      const { latitude, longitude, accuracy } = position.coords;
      const accuracyLabel =
        accuracy >= 1000
          ? `${(accuracy / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`
          : `${Math.ceil(accuracy)} m`;

      // Não aceita coordenadas com precisão insuficiente.
      if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 1000) {
        setGpsWarning(
          Number.isFinite(accuracy) && accuracy >= 0
            ? `Localização imprecisa: margem de erro estimada de ${accuracyLabel}. Informe manualmente seu local de partida.`
            : "Precisão indisponível. Informe manualmente seu local de partida.",
        );
        return;
      }
      if (accuracy > 100) {
        setGpsWarning(
          `Margem de erro estimada de ${accuracyLabel}. Confira o local de partida antes de calcular a rota.`,
        );
      }
      let location = { label: "Minha localização atual", latitude, longitude };
      try {
        const params = new URLSearchParams({
          latitude: String(latitude),
          longitude: String(longitude),
        });
        const response = await fetch(`/api/reverse-geocode?${params}`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error("Endereço indisponível");
        const data = await response.json();
        location = { ...location, label: data.label || location.label };
      } catch {
        setGpsError(
          "Localização obtida, mas não foi possível identificar o endereço.",
        );
      }
      handleSelect(location);
      onGpsSelect?.(location);
    } catch (error) {
      setGpsError(
        error.code === 1
          ? "Permissão de localização negada."
          : error.code === 3
            ? "Tempo limite de localização atingido. Tente novamente."
            : "Não foi possível obter sua localização.",
      );
    } finally {
      setGpsLoading(false);
      onGpsLoading?.(false);
    }
  }

  return (
    <div className="address-search">
      <label htmlFor={id}>{label}</label>

      <input
        id={id}
        type="text"
        placeholder={placeholder}
        value={text}
        onChange={handleChange}
        autoComplete="off"
        disabled={gpsLoading}
      />

      {onGpsSelect && (
        <button
          type="button"
          className="abp-gps-button"
          disabled={gpsLoading}
          onClick={handleGps}
        >
          <span aria-hidden="true">◎</span>{" "}
          {gpsLoading ? "Localizando..." : "Usar minha localização"}
        </button>
      )}
      {gpsError && (
        <p className="search-error" role="status">
          {gpsError}
        </p>
      )}
      {gpsWarning && (
        <div className="abp-gps-warning" role="status">
          <strong>⚠ Atenção à precisão</strong>
          <p>{gpsWarning}</p>
        </div>
      )}
      {loading && <p className="search-status">Buscando endereços...</p>}

      {error && <p className="search-error">{error}</p>}

      {suggestions.length > 0 && (
        <ul className="address-suggestions">
          {suggestions.map((location, index) => (
            <li key={index}>
              <button
                type="button"
                onClick={() => {
                  setGpsWarning("");
                  setGpsError("");
                  handleSelect(location);
                }}
              >
                📍 {location.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Ajusta automaticamente o zoom do mapa
function FitRoute({ coordinates }) {
  const map = useMap();

  useEffect(() => {
    if (coordinates.length > 0) {
      map.fitBounds(coordinates, {
        padding: [30, 30],
        animate: false,
      });
    }
  }, [coordinates, map]);

  return null;
}

function ResizeMap({ active }) {
  const map = useMap();
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(frame);
  }, [active, map]);
  return null;
}

function CenterGps({ location }) {
  const map = useMap();
  useEffect(() => {
    if (location) map.setView([location.latitude, location.longitude], 15);
  }, [location, map]);
  return null;
}

// Componente principal do planejador de viagens
function TripPlanner({
  active,
  priceSource,
  tank,
  onTankSettings,
  selectedVehicle,
  roadConsumption,
  fuelPrice,
  selectedFuel,
}) {
  const [origin, setOrigin] = useState(null);
  const [gpsLocation, setGpsLocation] = useState(null);
  const [gpsPending, setGpsPending] = useState(false);
  const [destination, setDestination] = useState(null);
  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [roundTrip, setRoundTrip] = useState(false);
  const [saveState,setSaveState]=useState(null);
  const [stationState,setStationState]=useState(null);
  const [stationPage,setStationPage]=useState(1);
  const nearby=stationState?.routeId===route?.id?stationState:null;
  const stations=nearby?.data?.stations??[];
  const snapshot=route?JSON.stringify([route.id,roundTrip,selectedVehicle?.id,roadConsumption,fuelPrice,selectedFuel]):null;
  const saved=saveState?.snapshot===snapshot?saveState:null;

  async function saveTrip(){
    if(!route||saveState?.pending)return;
    setSaveState({snapshot,pending:true});
    try{
      const result=await apiRequest("/api/trips",{method:"POST",body:{
        routeId:route.id,roundTrip,vehicle:selectedVehicle??null,fuel:selectedFuel||null,
        consumption:roadConsumption>0?roadConsumption:null,fuelPrice:fuelPrice>0?fuelPrice:null,
      }});
      setSaveState({snapshot,pending:false,message:result.created?"Viagem salva no histórico!":"Viagem atualizada no histórico!"});
    }catch(error){setSaveState({snapshot,pending:false,error:error.message});}
  }
  async function searchStations(){
    if(!route||nearby?.pending)return;
    const routeId=route.id;
    setStationPage(1);setStationState({routeId,pending:true});
    try{
      const data=await apiRequest(`/api/route/${encodeURIComponent(routeId)}/stations`,{method:"POST"});
      setStationState(previous=>previous?.routeId===routeId?{routeId,data}:previous);
    }catch(error){setStationState(previous=>previous?.routeId===routeId?{routeId,error:error.message}:previous);}
  }

  // Calcula a distância total
  const totalDistance = route ? route.distance * (roundTrip ? 2 : 1) : null;

  // Calcula a quantidade de combustível necessária
  const estimatedLiters =
    totalDistance !== null &&
    Number.isFinite(roadConsumption) &&
    roadConsumption > 0
      ? totalDistance / roadConsumption
      : null;

  // Calcula o custo estimado da viagem
  const estimatedCost =
    estimatedLiters !== null && Number.isFinite(fuelPrice) && fuelPrice > 0
      ? estimatedLiters * fuelPrice
      : null;

  const topUp = estimateTripTopUp(tank, estimatedLiters, fuelPrice);

  // Seleciona a origem
  function handleOriginSelect(location) {
    setOrigin(location);
    setGpsLocation(null);
    setRoute(null);
    setRouteError("");
  }

  // Seleciona o destino
  function handleDestinationSelect(location) {
    setDestination(location);
    setRoute(null);
    setRouteError("");
  }

  // Consulta o back-end para calcular a rota
  async function handleCalculateRoute() {
    if (!origin || !destination || gpsPending) return;

    try {
      setRouteLoading(true);
      setRouteError("");
      setRoute(null);

      const response = await fetch("/api/route", {
        method: "POST",
        signal: AbortSignal.timeout(30000),

        headers: {
          "Content-Type": "application/json",
          "X-Abastece-Request": "1",
        },

        body: JSON.stringify({
          origin,
          destination,
        }),
      });

      if (!response.ok) {
        const details = await response.text();

        throw new Error(`Erro HTTP ${response.status}: ${details}`);
      }

      const data = await response.json();
      if (
        typeof data.routeId !== "string" ||
        !Number.isFinite(data.distance) ||
        !Number.isFinite(data.duration) ||
        !Array.isArray(data.coordinates) ||
        !data.coordinates.length
      )
        throw new Error("Rota inválida ou indisponível.");

      // Converte as coordenadas para o formato do Leaflet
      const coordinates = data.coordinates.map(([longitude, latitude]) => [
        latitude,
        longitude,
      ]);

      setRoute({
        id: data.routeId,
        distance: data.distance,
        duration: data.duration,
        coordinates,
      });
    } catch (error) {
      console.error("Erro ao calcular rota:", error);

      setRouteError(
        "Não foi possível calcular a rota. Confira o servidor e tente novamente.",
      );
    } finally {
      setRouteLoading(false);
    }
  }

  return (
    <section className="trip-planner">
      {/* Cabeçalho */}
      <div className="trip-header">
        <h2>Planejador de viagens</h2>

        <p>
          Escolha os endereços e calcule a distância, o tempo e o custo
          estimado.
        </p>
      </div>

      {/* Formulário de origem e destino */}
      <div className="trip-form">
        <fieldset
          disabled={routeLoading}
          style={{
            border: "none",
            padding: 0,
            margin: 0,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: "15px",
          }}
        >
          <AddressSearch
            id="origin"
            label="Origem"
            placeholder="Digite o local de partida"
            onSelect={handleOriginSelect}
            onGpsSelect={setGpsLocation}
            onGpsLoading={setGpsPending}
          />

          <AddressSearch
            id="destination"
            label="Destino"
            placeholder="Digite o destino"
            onSelect={handleDestinationSelect}
          />

          <button
            className="calculate-route-button"
            type="button"
            disabled={!origin || !destination || routeLoading || gpsPending}
            onClick={handleCalculateRoute}
          >
            {routeLoading ? "Calculando rota..." : "Calcular rota"}
          </button>
        </fieldset>

        {routeError && <p className="search-error">{routeError}</p>}
      </div>

      {/* Mapa interativo */}
      <div className="trip-map">
        <MapContainer
          center={[-3.686, -39.586]}
          zoom={12}
          scrollWheelZoom={false}
          style={{
            height: "100%",
            width: "100%",
          }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <ResizeMap active={active} />
          <CenterGps location={gpsLocation} />

          {/* Marcador de origem */}
          {origin && (
            <CircleMarker
              center={[origin.latitude, origin.longitude]}
              radius={8}
              pathOptions={{
                color: "#ffffff",
                fillColor: "#b5f542",
                fillOpacity: 1,
                weight: 2,
              }}
            >
              <Popup>
                <strong>Origem</strong>
                <br />
                {origin.label}
              </Popup>
            </CircleMarker>
          )}

          {/* Marcador de destino */}
          {destination && (
            <CircleMarker
              center={[destination.latitude, destination.longitude]}
              radius={8}
              pathOptions={{
                color: "#ffffff",
                fillColor: "#74a7ff",
                fillOpacity: 1,
                weight: 2,
              }}
            >
              <Popup>
                <strong>Destino</strong>
                <br />
                {destination.label}
              </Popup>
            </CircleMarker>
          )}

          {/* Desenha o percurso */}
          {route && (
            <>
              <Polyline
                positions={route.coordinates}
                pathOptions={{
                  color: "#77ad20",
                  weight: 5,
                  opacity: 0.9,
                }}
              />

              <FitRoute coordinates={route.coordinates} />
              {stations.map(station=><CircleMarker key={station.id} center={[station.latitude,station.longitude]} radius={6}
                pathOptions={{color:"#ffd17b",fillColor:"#ffc875",fillOpacity:0.9,weight:2}}>
                <Popup><strong>{station.name}</strong><br/>{station.address}<br/>{decimal(station.distanceFromRoute,2)} km da rota (linha reta)</Popup>
              </CircleMarker>)}
            </>
          )}
        </MapContainer>
      </div>

      <div className="abp-trip-legend">
        <span>Origem</span>
        <span>Destino</span>
        {stations.length>0&&<span className="trip-station-legend">Postos</span>}
      </div>

      {route && (
        <div className="abp-trip-results">
          <h3>Informações da viagem</h3>
          <div
            className="abp-trip-mode"
            role="group"
            aria-label="Tipo de viagem"
          >
            <button
              type="button"
              aria-pressed={!roundTrip}
              onClick={() => setRoundTrip(false)}
            >
              Somente ida
            </button>
            <button
              type="button"
              aria-pressed={roundTrip}
              onClick={() => setRoundTrip(true)}
            >
              Ida e volta
            </button>
          </div>
          <div className="abp-trip-stats">
            <div className="abp-trip-stat">
              <span>Distância total</span>
              <strong>{totalDistance.toFixed(1).replace(".", ",")} km</strong>
            </div>
            <div className="abp-trip-stat">
              <span>Tempo estimado</span>
              <strong>
                {Math.floor(
                  Math.round(route.duration * (roundTrip ? 2 : 1)) / 60,
                )}
                h {Math.round(route.duration * (roundTrip ? 2 : 1)) % 60}min
              </strong>
            </div>
          </div>
          <h3>Estimativa de combustível</h3>
          {!selectedVehicle ? (
            <p className="abp-trip-note">
              Selecione seu veículo para calcular os gastos.
            </p>
          ) : estimatedLiters === null ? (
            <p className="abp-trip-note">
              O consumo rodoviário deste veículo ainda não está cadastrado.
            </p>
          ) : (
            <>
              <p className="abp-trip-vehicle">
                {selectedVehicle.marca} {selectedVehicle.modelo} •{" "}
                {selectedVehicle.ano}
              </p>
              <div className="abp-trip-stats">
                <div className="abp-trip-stat">
                  <span>Consumo rodoviário</span>
                  <strong>
                    {roadConsumption.toLocaleString("pt-BR")} km/L
                  </strong>
                </div>
                <div className="abp-trip-stat">
                  <span>Combustível necessário</span>
                  <strong>
                    {estimatedLiters.toFixed(2).replace(".", ",")} L
                  </strong>
                </div>
              </div>
              {estimatedCost === null ? (
                <p className="abp-trip-note">
                  Preço do combustível indisponível.
                </p>
              ) : (
                <>
                  <div className="abp-trip-cost">
                    <span>Custo estimado da viagem</span>
                    <strong>
                      {estimatedCost.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </strong>
                    <small>
                      {selectedFuel} ·{" "}
                      {fuelPrice.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                      /L
                    </small>
                  </div>
                  <FuelCostNotice />
                </>
              )}
              {topUp ? (
                <>
                  <div className="abp-trip-stats">
                    <div className="abp-trip-stat">
                      <span>Combustível no tanque (leitura salva)</span>
                      <strong>{decimal(tank.remaining, 2)} L</strong>
                    </div>
                    <div className="abp-trip-stat">
                      <span>Litros adicionais para o percurso</span>
                      <strong>{decimal(topUp.extra, 2)} L</strong>
                    </div>
                    <div className="abp-trip-stat">
                      <span>Gasto adicional estimado</span>
                      <strong>
                        {topUp.cost != null ? currency(topUp.cost) : "—"}
                      </strong>
                    </div>
                  </div>

                  {topUp.requiresStop && (
                    <p className="fuel-warning">
                      A rota supera a autonomia de um tanque cheio. Planeje
                      paradas para abastecer.
                    </p>
                  )}
                  <p className="abp-trip-note">
                    A leitura é manual e pode estar desatualizada. Os litros
                    adicionais são o mínimo teórico, sem reserva de segurança;
                    não substituem a margem para desvios e variações no consumo.
                  </p>
                  <button
                    className="text-button"
                    type="button"
                    onClick={onTankSettings}
                  >
                    Atualizar nível do tanque →
                  </button>
                </>
              ) : (
                <button
                  className="text-button"
                  type="button"
                  onClick={onTankSettings}
                >
                  Informar nível do tanque para estimar o gasto adicional →
                </button>
              )}
              <p className="abp-trip-note">
                Estimativa baseada no consumo rodoviário e no{" "}
                {priceSource || "preço selecionado"}. Não inclui pedágios.
              </p>
            </>
          )}
          <div className="trip-save-actions">
            <button type="button" className="primary-button" onClick={saveTrip} disabled={saveState?.pending||Boolean(saved?.message)}>{saved?.pending?"Salvando…":saved?.message?"Viagem salva":"Salvar no histórico"}</button>
            <small className="source-note">Salve os endereços e a estimativa atual no histórico privado da sua conta.</small>
            {saved?.message&&<p role="status" className="fuel-compatible">{saved.message}</p>}
            {saved?.error&&<p role="alert" className="fuel-warning">{saved.error}</p>}
          </div>
          <section className="trip-nearby">
            <h3>Postos próximos ao trajeto</h3>
            <p className="abp-trip-note">Encontre postos cadastrados no OpenStreetMap a até 2 km da rota em linha reta. A busca envia o trajeto simplificado ao serviço Overpass. Confirme acesso, funcionamento e preço antes de viajar.</p>
            <button type="button" className="secondary-button" onClick={searchStations} disabled={nearby?.pending}>{nearby?.pending?"Buscando postos…":nearby?.data?"Atualizar postos":"Buscar postos na rota"}</button>
            {nearby?.error&&<p className="fuel-warning" role="alert">{nearby.error}</p>}
            {nearby?.data&&<>
              <p role="status" className="source-note">{stations.length ? `${stations.length} posto(s) encontrado(s), marcados no mapa.`:"Nenhum posto encontrado neste corredor. Isso não significa que não existam postos na região."}</p>
              {nearby.data.truncated&&<p className="fuel-warning">Busca limitada pelo volume de resultados. Divida a viagem em trechos menores para consultar mais postos.</p>}
              <div className="trip-station-list">{stations.slice((stationPage-1)*12,stationPage*12).map(station=><article key={station.id} className="trip-station-card">
                <div><strong>{station.name}</strong>{station.address&&<small>{station.address}</small>}<small>Próximo ao km {decimal(station.kmAlongRoute,1)} da ida</small></div>
                <div><strong>{decimal(station.distanceFromRoute,2)} km</strong><small>da rota • linha reta</small><a className="text-button" href={`https://www.openstreetmap.org/${station.id}`} target="_blank" rel="noopener noreferrer">Ver no mapa</a></div>
              </article>)}</div>
              {stations.length>12&&<div className="community-pagination"><button type="button" className="secondary-button" disabled={stationPage===1} onClick={()=>setStationPage(n=>n-1)}>Anterior</button><small>Página {stationPage} de {Math.ceil(stations.length/12)}</small><button type="button" className="secondary-button" disabled={stationPage*12>=stations.length} onClick={()=>setStationPage(n=>n+1)}>Próxima</button></div>}
              <p className="source-note">Fonte: © colaboradores do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>. Os preços não são fornecidos por esse serviço. Distâncias aproximadas, não representam o desvio rodoviário. {roundTrip?"Postos do percurso de ida; confirme o caminho de volta.":""}</p>
            </>}
          </section>
          {roundTrip && (
            <p className="abp-trip-note">
              Ida e volta estimadas pelo dobro da distância e do tempo de ida.
            </p>
          )}
        </div>
      )}

      {/* Rodapé */}
      <div className="trip-footer">
        <span className="trip-status-dot"></span>

        {route ? "Rota calculada com sucesso" : "Mapa interativo"}
      </div>
    </section>
  );
}

export default TripPlanner;
