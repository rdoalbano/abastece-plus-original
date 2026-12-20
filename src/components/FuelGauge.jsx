import { useState } from "react";
import "./FuelGauge.css";

function FuelGauge() {
  const [fuelLevel, setFuelLevel] = useState(62);

  const needleAngle = (fuelLevel / 100) * 270 - 135;

  return (
    <div className="fuel-gauge-container">
      <div
        className="fuel-gauge"
        style={{
          "--fuel-angle": `${fuelLevel * 2.7}deg`,
        }}
      >
        <div className="gauge-rim">
          <div className="gauge-inner">
            {/* Marcações do medidor */}
            <span className="gauge-mark mark-e">E</span>
            <span className="gauge-mark mark-quarter">¼</span>
            <span className="gauge-mark mark-half">½</span>
            <span className="gauge-mark mark-three-quarter">¾</span>
            <span className="gauge-mark mark-f">F</span>

            {/* Centro do medidor */}
            <div className="gauge-center">
              {/* Ponteiro */}
              <div className="needle-container">
                <div
                  className="gauge-needle"
                  style={{
                    transform: `translateX(-50%) rotate(${needleAngle}deg)`,
                  }}
                />
                <div className="needle-hub" />
              </div>

              
              <h2>{fuelLevel}%</h2>
            </div>
          </div>
        </div>
      </div>

      {/* Controle de combustível */}
      <p className="fuel-section-title">NÍVEL DE COMBUSTÍVEL</p>
      <div className="fuel-control">
        
        <label htmlFor="fuel-level">Ajustar combustível</label>

        <input
          id="fuel-level"
          type="range"
          min="0"
          max="100"
          value={fuelLevel}
          onChange={(event) => setFuelLevel(Number(event.target.value))}
        />

        <div className="fuel-control-values">
          <span>Vazio</span>
          <strong>{fuelLevel}%</strong>
          <span>Cheio</span>
        </div>
      </div>
    </div>
  );
}

export default FuelGauge;
