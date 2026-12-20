
import { useState } from "react";

function VehicleForm({ onSave }) {
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [fuel, setFuel] = useState("gasolina");
  const [urbanConsumption, setUrbanConsumption] = useState("");
  const [roadConsumption, setRoadConsumption] = useState("");

  function handleSubmit(event) {
    event.preventDefault();

    const vehicle = {
      brand,
      model,
      year,
      fuel,
      urbanConsumption: Number(urbanConsumption),
      roadConsumption: Number(roadConsumption),
    };

    onSave(vehicle);
  }

  return (
    <section className="vehicle-form">
      <h2>Meu veículo</h2>
      <p>Cadastre seu veículo para calcular sua autonomia.</p>

      <form onSubmit={handleSubmit}>
        <label>Marca</label>
        <input
          type="text"
          placeholder="Ex: Toyota"
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          required
        />

        <label>Modelo</label>
        <input
          type="text"
          placeholder="Ex: Corolla"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          required
        />

        <label>Ano</label>
        <input
          type="number"
          placeholder="Ex: 2022"
          min="1950"
          max={new Date().getFullYear() + 1}
          value={year}
          onChange={(event) => setYear(event.target.value)}
          required
        />

        <label>Combustível</label>
        <select
          value={fuel}
          onChange={(event) => setFuel(event.target.value)}
        >
          <option value="gasolina">Gasolina</option>
          <option value="etanol">Etanol</option>
          <option value="flex">Flex</option>
          <option value="diesel">Diesel</option>
        </select>

        <label>Consumo urbano (km/l)</label>
        <input
          type="number"
          placeholder="Ex: 10.5"
          min="0.1"
          step="0.1"
          value={urbanConsumption}
          onChange={(event) =>
            setUrbanConsumption(event.target.value)
          }
          required
        />

        <label>Consumo rodoviário (km/l)</label>
        <input
          type="number"
          placeholder="Ex: 13.5"
          min="0.1"
          step="0.1"
          value={roadConsumption}
          onChange={(event) =>
            setRoadConsumption(event.target.value)
          }
          required
        />

        <button type="submit">
          Salvar veículo
        </button>
      </form>
    </section>
  );
}

export default VehicleForm;
