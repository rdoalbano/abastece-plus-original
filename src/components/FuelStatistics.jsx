import { useState } from "react";
import "./FuelStatistics.css";


import {
  getAvailableMonths,
  formatMonth,
  filterFuelRecords,
  calculateFuelStatistics,
  getMonthlySpending,
} from "../utils/fuelStatistics";

import { fuelLabels } from "../utils/fuelCompatibility";

// ========================================
// FORMATAÇÃO
// ========================================

function formatCurrency(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatLiters(value) {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// ========================================
// COMPONENTE DE ESTATÍSTICAS
// ========================================

function FuelStatistics({ history = [] }) {
  const [monthPreference, setMonthPreference] = useState(
    () => getAvailableMonths(history)[0] ?? "all",
  );

  const [fuelPreference, setFuelPreference] = useState("all");

  // ========================================
  // FILTROS DISPONÍVEIS
  // ========================================

  const months = getAvailableMonths(history);

  const availableFuels = [
    ...new Set(
      filterFuelRecords(history).map(
        (record) => record.fuel,
      ),
    ),
  ];

  const selectedMonth =
    monthPreference === "all" ||
    months.includes(monthPreference)
      ? monthPreference
      : "all";

  const selectedFuel =
    fuelPreference === "all" ||
    availableFuels.includes(fuelPreference)
      ? fuelPreference
      : "all";

  // ========================================
  // ESTATÍSTICAS FILTRADAS
  // ========================================

  const filteredHistory = filterFuelRecords(history, {
    month: selectedMonth,
    fuel: selectedFuel,
  });

  const statistics =
    calculateFuelStatistics(filteredHistory);

  // ========================================
  // DADOS DO GRÁFICO
  // ========================================

  const chartHistory = filterFuelRecords(history, {
    fuel: selectedFuel,
  });

  const monthlySpending = getMonthlySpending(
    chartHistory,
    6,
  );

  const maxSpending = Math.max(
    ...monthlySpending.map(
      (month) => month.totalSpent,
    ),
    1,
  );

  const hasChartData = monthlySpending.some(
    (month) => month.totalSpent > 0,
  );

  // ========================================
  // INTERFACE
  // ========================================

  return (
    <section className="fuel-statistics">
      <h2>Estatísticas de abastecimento</h2>

      {/* FILTROS */}

      <div className="statistics-filters">
        <div className="statistics-filter">
          <label htmlFor="statistics-month">
            Período
          </label>

          <select
            id="statistics-month"
            value={selectedMonth}
            onChange={(event) =>
              setMonthPreference(event.target.value)
            }
          >
            <option value="all">
              Todos os períodos
            </option>

            {months.map((month) => (
              <option key={month} value={month}>
                {formatMonth(month)}
              </option>
            ))}
          </select>
        </div>

        <div className="statistics-filter">
          <label htmlFor="statistics-fuel">
            Combustível
          </label>

          <select
            id="statistics-fuel"
            value={selectedFuel}
            onChange={(event) =>
              setFuelPreference(event.target.value)
            }
          >
            <option value="all">
              Todos os combustíveis
            </option>

            {availableFuels.map((fuel) => (
              <option key={fuel} value={fuel}>
                {fuelLabels[fuel] || fuel}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* INDICADORES */}

      <div className="statistics-grid">
        <div className="statistics-card">
          <span>Total gasto</span>

          <strong>
            {formatCurrency(statistics.totalSpent)}
          </strong>
        </div>

        <div className="statistics-card">
          <span>Litros abastecidos</span>

          <strong>
            {formatLiters(statistics.totalLiters)} L
          </strong>
        </div>

        <div className="statistics-card">
          <span>Abastecimentos</span>

          <strong>
            {statistics.totalRefills}
          </strong>
        </div>

        <div className="statistics-card">
          <span>Gasto médio por abastecimento</span>

          <strong>
            {formatCurrency(statistics.averageSpent)}
          </strong>
        </div>
      </div>

      {/* ESTATÍSTICAS POR COMBUSTÍVEL */}

      <div className="statistics-fuel-section">
        <h3>Desempenho por combustível</h3>

        {statistics.byFuel.length === 0 ? (
          <p>
            Nenhum abastecimento encontrado
            para o período selecionado.
          </p>
        ) : (
          statistics.byFuel.map((item) => (
            <div
              className="statistics-fuel-card"
              key={item.fuel}
            >
              <h4>
                {fuelLabels[item.fuel] || item.fuel}
              </h4>

              <div className="statistics-fuel-details">
                <div>
                  <span>Total gasto</span>

                  <strong>
                    {formatCurrency(item.totalSpent)}
                  </strong>
                </div>

                <div>
                  <span>Litros abastecidos</span>

                  <strong>
                    {formatLiters(item.totalLiters)} L
                  </strong>
                </div>

                <div>
                  <span>Preço médio por litro</span>

                  <strong>
                    {formatCurrency(item.averagePrice)}
                  </strong>
                </div>

                <div>
                  <span>Abastecimentos</span>

                  <strong>
                    {item.totalRefills}
                  </strong>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* GRÁFICO DE GASTOS */}

      <div className="statistics-chart-section">
        <h3>Evolução dos gastos</h3>

        <p className="statistics-chart-description">
          Últimos 6 meses —{" "}
          {selectedFuel === "all"
            ? "Todos os combustíveis"
            : fuelLabels[selectedFuel] || selectedFuel}
        </p>

        {!hasChartData ? (
          <p className="statistics-empty">
            Nenhum abastecimento registrado
            nos últimos seis meses.
          </p>
        ) : (
          <div className="statistics-chart">
            {monthlySpending.map((month) => {
              const height =
                (month.totalSpent / maxSpending) * 100;

              return (
                <div
                  className="statistics-chart-column"
                  key={month.month}
                >
                  <div className="statistics-chart-value">
                    {formatCurrency(month.totalSpent)}
                  </div>

                  <div className="statistics-chart-track">
                    <div
                      className="statistics-chart-bar"
                      style={{
                        height: `${height}%`,
                      }}
                      title={`${formatMonth(month.month)} — ${formatCurrency(month.totalSpent)}`}
                      aria-label={`${month.label}: ${formatCurrency(month.totalSpent)}`}
                    />
                  </div>

                  <span className="statistics-chart-label">
                    {month.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export default FuelStatistics;