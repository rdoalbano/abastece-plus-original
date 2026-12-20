import { useRef, useState } from "react";

import FuelStatistics from "./FuelStatistics";

import { apiRequest } from "../utils/api.js";
import { calculateRealConsumption } from "../utils/realConsumption.js";

import { fuelLabels, getCompatibleFuels } from "../utils/fuelCompatibility";

import "./FuelHistory.css";

// ========================================
// FORMATAÇÃO DE DATA
// ========================================

function getToday() {
  const date = new Date();

  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR");
}

// ========================================
// FORMATAÇÃO MONETÁRIA
// ========================================

function formatCurrency(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

// Adiciona automaticamente a vírgula

function formatMoneyInput(value) {
  const digits = value.replace(/\D/g, "").slice(0, 12);

  if (!digits) return "";

  const number = Number(digits) / 100;

  return number.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Converte o valor formatado em número

function parseMoneyInput(value) {
  const digits = value.replace(/\D/g, "");

  return Number(digits) / 100;
}

// ========================================
// COMPONENTE
// ========================================

function FuelHistory({ selectedVehicle, selectedFuel, history, legacyBreaks=[], onHistoryChange }) {
  const [busy,setBusy]=useState(false);
  const [odometer,setOdometer]=useState("");
  const [fullTank,setFullTank]=useState(false);
  const pending=useRef(null);

  const [date, setDate] = useState(getToday);

  const [amount, setAmount] = useState("");

  const [pricePerLiter, setPricePerLiter] = useState("");

  const [fuelPreference, setFuelPreference] = useState(
    selectedFuel || "gasolina",
  );

  const [error, setError] = useState("");

  const [success, setSuccess] = useState("");

  // ========================================
  // COMBUSTÍVEL DO ABASTECIMENTO
  // ========================================

  const availableFuels = selectedVehicle
    ? getCompatibleFuels(selectedVehicle)
    : Object.keys(fuelLabels);

  const fuel = availableFuels.includes(fuelPreference)
    ? fuelPreference
    : (availableFuels[0] ?? "");

  // ========================================
  // CONVERSÃO DOS VALORES
  // ========================================

  const amountNumber = parseMoneyInput(amount);

  const priceNumber = parseMoneyInput(pricePerLiter);

  const validAmount = Number.isFinite(amountNumber) && amountNumber > 0 && amountNumber <= 100000;

  const validPrice = Number.isFinite(priceNumber) && priceNumber > 0 && priceNumber <= 1000;

  const validDate = Boolean(date && date <= getToday());
  const validOdometer=odometer===""||(/^\d+$/.test(odometer)&&Number(odometer)<=2000000);

  const canRegister = Boolean(
    fuel && fuelLabels[fuel] && validAmount && validPrice && validDate && validOdometer && amountNumber / priceNumber <= 5000,
  );

  const calculatedLiters =
    validAmount && validPrice ? amountNumber / priceNumber : null;

  // ========================================
  // REGISTRAR ABASTECIMENTO
  // ========================================

  async function handleAddFuel(event) {
    event.preventDefault();
    if(busy)return;
    setError("");setSuccess("");
    if(!canRegister){setError("Preencha corretamente todos os campos.");return;}
    const details={
      date,vehicle:selectedVehicle?{
        id:String(selectedVehicle.id),marca:selectedVehicle.marca,modelo:selectedVehicle.modelo,ano:selectedVehicle.ano,motor:selectedVehicle.motor??"",combustivel_tipo:selectedVehicle.combustivel_tipo
      }:null,
      fuel,amount:amountNumber,pricePerLiter:priceNumber,liters:calculatedLiters,
      odometer:selectedVehicle&&odometer!==""?Number(odometer):null,
      fullTank:Boolean(selectedVehicle&&odometer!==""&&fullTank),
    };
    const key=JSON.stringify(details);
    if(pending.current?.key!==key)pending.current={key,record:{
      id:globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2)}`,createdAt:new Date().toISOString(),...details,
    }};
    setBusy(true);
    try{
      const result=await apiRequest("/api/fuel-records",{method:"POST",body:pending.current.record});
      onHistoryChange(previous=>[result.record,...previous.filter(r=>r.id!==result.record.id)]);
      pending.current=null;
      setAmount("");setPricePerLiter("");setOdometer("");setFullTank(false);
      setSuccess("Abastecimento registrado com sucesso!");
    }catch(err){setError(err.message);}finally{setBusy(false);}
  }

  async function handleDeleteFuel(id) {
    if(busy||!window.confirm("Deseja excluir este abastecimento do histórico?"))return;
    setError("");setSuccess("");setBusy(true);
    try {
      await apiRequest("/api/fuel-records/"+encodeURIComponent(id),{method:"DELETE"});
      onHistoryChange(previous=>previous.filter(r=>r.id!==id));
      setSuccess("Abastecimento excluído com sucesso.");
    }catch(err){
      if(err.status===404){onHistoryChange(previous=>previous.filter(r=>r.id!==id));setSuccess("O registro já não existe na conta.");}
      else setError(err.message);
    }finally{setBusy(false);}
  }

  // ========================================
  // ESTATÍSTICAS MENSAIS
  // ========================================

  const currentMonth = getToday().slice(0, 7);

  const monthlyHistory = history.filter((record) =>
    record.date.startsWith(currentMonth),
  );

  const totalSpent = monthlyHistory.reduce(
    (total, record) => total + record.amount,
    0,
  );

  const totalLiters = monthlyHistory.reduce(
    (total, record) => total + record.liters,
    0,
  );

  const sortedHistory = [...history].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")),
  );

  // ========================================
  // INTERFACE
  // ========================================

  return (
    <section className="fuel-history">
      <h2>Histórico de abastecimentos</h2>

      {/* RESUMO MENSAL */}

      <div className="fuel-history-summary">
        <div className="fuel-history-summary-card">
          <span>Total gasto no mês</span>

          <strong>{formatCurrency(totalSpent)}</strong>
        </div>

        <div className="fuel-history-summary-card">
          <span>Total abastecido no mês</span>

          <strong>{totalLiters.toFixed(2).replace(".", ",")} L</strong>
        </div>
      </div>

      {/* FORMULÁRIO */}

      <form className="fuel-history-form" onSubmit={handleAddFuel}>
        <h3>Registrar abastecimento</h3>

        <p className="fuel-history-vehicle">
          {selectedVehicle
            ? `${selectedVehicle.marca} ${selectedVehicle.modelo} ${selectedVehicle.ano}`
            : "Sem veículo vinculado"}
        </p>

        {/* TIPO DE COMBUSTÍVEL */}

        <label htmlFor="history-fuel">Tipo de combustível</label>

        <select
          id="history-fuel"
          value={fuel}
          disabled={!availableFuels.length}
          onChange={(event) => setFuelPreference(event.target.value)}

        >
          {!availableFuels.length && (
            <option value="">Nenhum combustível compatível</option>
          )}

          {availableFuels.map((item) => (
            <option key={item} value={item}>
              {fuelLabels[item]}
            </option>
          ))}
        </select>

        {/* DATA DO ABASTECIMENTO */}

        <label htmlFor="history-date">Data do abastecimento</label>

        <input
          id="history-date"
          type="date"
          value={date}
          max={getToday()}
          onChange={(event) => setDate(event.target.value)}
          required
        />

        {/* VALOR PAGO */}

        <label htmlFor="history-amount">Valor pago (R$)</label>

        <input
          id="history-amount"
          type="text"
          inputMode="numeric"
          placeholder="0,00"
          value={amount}
          onChange={(event) => setAmount(formatMoneyInput(event.target.value))}
          required
        />

        {/* PREÇO POR LITRO */}

        <label htmlFor="history-price">Preço pago por litro (R$)</label>

        <input
          id="history-price"
          type="text"
          inputMode="numeric"
          placeholder="0,00"
          value={pricePerLiter}
          onChange={(event) =>
            setPricePerLiter(formatMoneyInput(event.target.value))
          }
          required
        />

        {selectedVehicle&&<>
          <label htmlFor="history-odometer">Quilometragem do painel (km, opcional)</label>
          <input id="history-odometer" inputMode="numeric" type="text" value={odometer} maxLength={7} placeholder="Ex.: 42500" onChange={e=>setOdometer(e.target.value.replace(/\D/g,""))}/>
          <label className="history-full-tank"><input type="checkbox" checked={fullTank} disabled={!odometer} onChange={e=>setFullTank(e.target.checked)}/> Completei o tanque neste abastecimento</label>
          <small>Informe a quilometragem sempre que abastecer e marque o tanque cheio quando aplicável para calcular o consumo real entre abastecimentos.</small>
        </>}

        {/* PRÉVIA DOS LITROS */}

        {calculatedLiters !== null && (
          <div className="fuel-history-summary-card">
            <span>Litros calculados</span>

            <strong>{calculatedLiters.toFixed(2).replace(".", ",")} L</strong>
          </div>
        )}

        {/* MENSAGENS */}

        {error && (
          <p className="fuel-warning" role="alert">
            {error}
          </p>
        )}

        {success && (
          <p className="fuel-compatible" role="status">
            {success}
          </p>
        )}

        {!canRegister && (
          <small>
            {!fuel
              ? "Selecione um combustível compatível."
              : !validDate
                ? "Informe a data do abastecimento."
                : !validAmount
                  ? "Informe o valor pago."
                  : "Informe o preço por litro."}
          </small>
        )}

        {/* BOTÃO DE REGISTRO */}

        <button
          type="submit"
          className="register-fuel-button"
          disabled={!canRegister||busy}
        >
          {busy?"Salvando…":"Registrar abastecimento"}
        </button>
      </form>

      {selectedVehicle&&<RealConsumption history={[...history,...legacyBreaks]} vehicle={selectedVehicle}/>}
      <FuelStatistics history={history} />

      {/* LISTA DE ABASTECIMENTOS */}

      <div className="fuel-history-list">
        <h3>Abastecimentos registrados</h3>

        {history.length === 0 ? (
          <p>Nenhum abastecimento registrado.</p>
        ) : (
          sortedHistory.map((record) => (
            <div className="fuel-history-item" key={record.id}>
              <div className="fuel-history-item-info">
                <span>{formatDate(record.date)}</span>

                <strong>
                  {record.vehicle
                    ? `${record.vehicle.marca} ${record.vehicle.modelo}`
                    : "Sem veículo vinculado"}
                </strong>

                <small>
                  {fuelLabels[record.fuel] || record.fuel}
                  {" • "}
                  {record.liters.toFixed(2).replace(".", ",")} L
                </small>

                <small>{formatCurrency(record.pricePerLiter)}/L</small>
                {record.odometer!=null&&<small>{record.odometer.toLocaleString("pt-BR")} km{record.fullTank?" · Tanque cheio":""}</small>}
              </div>

              <div className="fuel-history-item-value">
                <strong>{formatCurrency(record.amount)}</strong>

                <button
                  type="button"
                  className="delete-fuel-button"
                  onClick={() => handleDeleteFuel(record.id)}
                  aria-label="Excluir abastecimento" disabled={busy}
                >
                  Excluir
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function RealConsumption({history,vehicle}) {
  const rows=calculateRealConsumption(history,vehicle.id);
  return <section className="fuel-statistics"><h2>Consumo real do seu veículo</h2>
    <p className="statistics-chart-description">Média combinada entre abastecimentos completos consecutivos, incluindo os abastecimentos parciais registrados. Não separa cidade e estrada.</p>
    {!rows.length?<p className="statistics-empty">Registre pelo menos dois tanques completos com quilometragem e o mesmo combustível, incluindo todos os abastecimentos intermediários.</p>:
    <div className="statistics-grid">{rows.map(row=><div className="statistics-card" key={row.fuel}><span>{fuelLabels[row.fuel]} · {row.intervals} intervalo(s)</span><strong>{row.kmPerLiter.toLocaleString("pt-BR",{maximumFractionDigits:2})} km/L</strong><small>{formatCurrency(row.costPerKm)}/km · {Math.round(row.distance).toLocaleString("pt-BR")} km registrados</small></div>)}</div>}
  </section>;
}
export default FuelHistory;
