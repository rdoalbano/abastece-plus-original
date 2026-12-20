import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  findVehicleCandidates,
  findManualConsumption,
} from "../src/utils/vehicleMatcher.js";

import vehicleConsumption from "../src/data/vehicleConsumption.js";

// Carrega a base do Inmetro
const database = JSON.parse(
  fs.readFileSync(
    new URL(
      "../src/data/vehicles2026.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

// Simula um veículo retornado pela AutoDataAPI
const nivus = {
  marca: "Volkswagen",
  modelo: "NIVUS",
  ano: 2025,
  motor: "COMFORTLINE 200TSI AUTOMÁTICO",
  versao: "1.0-12V",
  combustivel_tipo: "Flex",
  transmissao_tipo: "Automática",
  transmissao_marchas: 6,
};

const tiguan = {
  marca: "VOLKSWAGEN",
  modelo: "Tiguan",
  ano: 2016,
  motor: "1.4-16V",
  combustivel_tipo: "Gasolina",
};

// TESTE 1
test("Encontra o Nivus utilizando gasolina", () => {
  const results = findVehicleCandidates(
    nivus,
    "gasolina",
    database,
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].consumoUrbano, 12.37196247);
  assert.equal(results[0].consumoRodoviario, 14.75817674);
});

// TESTE 2
test("Encontra o Nivus utilizando etanol", () => {
  const results = findVehicleCandidates(
    nivus,
    "etanol",
    database,
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].consumoUrbano, 8.612916056);
  assert.equal(results[0].consumoRodoviario, 10.34366391);
});

// TESTE 3
test("Não encontra consumo diesel para o Nivus", () => {
  const results = findVehicleCandidates(
    nivus,
    "diesel",
    database,
  );

  assert.equal(results.length, 0);
});

// TESTE 4
test("Rejeita transmissão incompatível", () => {
  const results = findVehicleCandidates(
    {
      ...nivus,
      transmissao_tipo: "Manual",
      transmissao_marchas: 5,
    },
    "gasolina",
    database,
  );

  assert.equal(results.length, 0);
});

// TESTE 5
test("Rejeita motorização incompatível", () => {
  const results = findVehicleCandidates(
    {
      ...nivus,
      versao: "2.0-16V",
    },
    "gasolina",
    database,
  );

  assert.equal(results.length, 0);
});

// TESTE 6
test("Preserva o consumo cadastrado do Tiguan 2016", () => {
  const result = findManualConsumption(
    tiguan,
    "gasolina",
    vehicleConsumption,
  );

  assert.ok(result);
  assert.equal(result.consumoUrbano, 10.1);
  assert.equal(result.consumoRodoviario, 11.6);
});

// TESTE 7
test("Não encontra consumo de um veículo inexistente", () => {
  const results = findVehicleCandidates(
    {
      ...nivus,
      modelo: "MODELO INEXISTENTE",
    },
    "gasolina",
    database,
  );

  assert.equal(results.length, 0);
});

// TESTE 8
test("Trata ausência de veículo sem gerar erro", () => {
  const results = findVehicleCandidates(
    null,
    "gasolina",
    database,
  );

  assert.deepEqual(results, []);
});
