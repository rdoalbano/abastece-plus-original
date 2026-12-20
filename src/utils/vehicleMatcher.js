import { normalizeText } from "./fuelCompatibility.js";

// Padroniza os nomes das marcas
function normalizeBrand(brand) {
  const normalized = normalizeText(brand);

  const aliases = {
    vw: "volkswagen",
    gm: "chevrolet",
  };

  return aliases[normalized] ?? normalized;
}

// Remove espaços e caracteres especiais
function normalizeIdentifier(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, "");
}

// Padroniza a transmissão da AutoDataAPI
function getApiTransmission(vehicle) {
  const type = normalizeText(vehicle.transmissao_tipo);
  const gears = vehicle.transmissao_marchas;

  const types = {
    manual: "M",
    automatica: "A",
    automatizada: "AM",
    cvt: "CVT",
  };

  const code = types[type];

  if (!code || !gears) {
    return null;
  }

  return normalizeIdentifier(`${code}-${gears}`);
}

// Verifica se motor e versão correspondem
function matchesConfiguration(vehicle, record) {
  const apiMotor = normalizeIdentifier(vehicle.motor);
  const apiVersion = normalizeIdentifier(vehicle.versao);

  const recordMotor = normalizeIdentifier(record.motor);
  const recordVersion = normalizeIdentifier(record.versao);

  if (
    !apiMotor ||
    !apiVersion ||
    !recordMotor ||
    !recordVersion
  ) {
    return false;
  }

  const directMatch =
    apiMotor === recordMotor &&
    apiVersion === recordVersion;

  const invertedMatch =
    apiMotor === recordVersion &&
    apiVersion === recordMotor;

  return directMatch || invertedMatch;
}

// Busca correspondências na base do Inmetro
export function findVehicleCandidates(
  vehicle,
  fuel,
  database,
) {
  if (!vehicle || !fuel || !Array.isArray(database)) {
    return [];
  }

  const transmission = getApiTransmission(vehicle);

  if (!transmission) {
    return [];
  }

  return database.filter((record) => {
    const sameBrand =
      normalizeBrand(vehicle.marca) ===
      normalizeBrand(record.marca);

    const sameModel =
      normalizeIdentifier(vehicle.modelo) ===
      normalizeIdentifier(record.modelo);

    const sameFuel =
      normalizeText(fuel) ===
      normalizeText(record.combustivel);

    const sameTransmission =
      transmission ===
      normalizeIdentifier(record.transmissaoInmetro);

    const sameConfiguration =
      matchesConfiguration(vehicle, record);

    return (
      sameBrand &&
      sameModel &&
      sameFuel &&
      sameTransmission &&
      sameConfiguration
    );
  });
}

// Busca os veículos já cadastrados manualmente
export function findManualConsumption(
  vehicle,
  fuel,
  database,
) {
  if (!vehicle || !fuel) {
    return null;
  }

  const matches = database.filter((record) => {
    return (
      normalizeBrand(vehicle.marca) ===
        normalizeBrand(record.marca) &&
      normalizeIdentifier(vehicle.modelo) ===
        normalizeIdentifier(record.modelo) &&
      Number(vehicle.ano) === Number(record.ano) &&
      normalizeIdentifier(vehicle.motor) ===
        normalizeIdentifier(record.motor) &&
      normalizeText(fuel) ===
        normalizeText(record.combustivel)
    );
  });

  return matches.length === 1 ? matches[0] : null;
}
