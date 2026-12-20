import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";

// Caminhos dos arquivos
const inputPath = path.resolve("datasets/VEICULOS_2026_v2.csv");

const outputPath = path.resolve("src/data/vehicles2026.json");

// Converte valores do CSV em números
function parseConsumption(value) {
  const text = String(value ?? "").trim();

  if (!text || text === "\\" || text === "ND") {
    return null;
  }

  const number = Number(text.replace(",", "."));

  return Number.isFinite(number) && number > 0 ? number : null;
}

// Lê o arquivo CSV
const csvContent = fs.readFileSync(inputPath, "latin1");

// Transforma o CSV em arrays
const rows = parse(csvContent, {
  delimiter: ";",
  skip_empty_lines: true,
  trim: true,
  bom: true,
  from_line: 2,
});

// Armazena os registros tratados
const vehicles = [];

// Contadores
let skippedVehicles = 0;

// Percorre todos os veículos
for (const row of rows) {
  const vehicle = {
    marca: row[1].trim(),
    modelo: row[2].trim(),
    versao: row[3].trim(),
    motor: row[4].trim(),
    propulsao: row[5].trim(),
    transmissaoInmetro: row[6].trim(),
    tipoCombustivel: row[9].trim(),
    edicaoPBEV: 2026,
    fonte: "Inmetro - PBEV 2026",
  };

  function addConsumption(fuel, urban, road) {
    const consumoUrbano = parseConsumption(urban);
    const consumoRodoviario = parseConsumption(road);

    if (consumoUrbano === null || consumoRodoviario === null) {
      return;
    }

    vehicles.push({
      ...vehicle,
      combustivel: fuel,
      consumoUrbano,
      consumoRodoviario,
    });
  }

  const previousLength = vehicles.length;

  // Identifica o padrão das colunas de consumo
  const pattern = row
    .slice(16, 24)
    .map((value) => (parseConsumption(value) !== null ? "1" : "0"))
    .join("");

  const isCombustion = vehicle.propulsao === "Combustão";

  // Identifica a estrutura alternativa
  const hasAlternativeLayout =
    isCombustion &&
    ((vehicle.tipoCombustivel === "F" && pattern === "11111100") ||
      (vehicle.tipoCombustivel === "G" && pattern === "00011100"));

  // Define as colunas de gasolina e diesel
  const urbanIndex = hasAlternativeLayout ? 19 : 18;
  const roadIndex = hasAlternativeLayout ? 20 : 19;

  // Importa somente os padrões reconhecidos
  if (isCombustion) {
    switch (vehicle.tipoCombustivel) {
      case "G":
        if (hasAlternativeLayout || pattern === "00110000") {
          addConsumption("Gasolina", row[urbanIndex], row[roadIndex]);
        }
        break;

      case "F":
        if (hasAlternativeLayout || pattern === "11110000") {
          addConsumption("Gasolina", row[urbanIndex], row[roadIndex]);

          addConsumption("Etanol", row[16], row[17]);
        }
        break;

      case "D":
        if (pattern === "00110000") {
          addConsumption("Diesel", row[18], row[19]);
        }
        break;

      case "E100":
        if (pattern === "11100000") {
          addConsumption("Etanol", row[16], row[17]);
        }
        break;
    }
  }

  if (vehicles.length === previousLength) {
    skippedVehicles++;
  }
}

// Garante que a pasta de destino existe
fs.mkdirSync(path.dirname(outputPath), {
  recursive: true,
});

// Salva o arquivo JSON
fs.writeFileSync(outputPath, JSON.stringify(vehicles, null, 2), "utf8");

// Exibe o resultado
console.log("================================");
console.log("IMPORTAÇÃO CONCLUÍDA!");
console.log("================================");
console.log("Veículos no CSV:", rows.length);
console.log("Registros de consumo:", vehicles.length);
console.log("Veículos ignorados:", skippedVehicles);
console.log("Arquivo gerado:", outputPath);
console.log("================================");
