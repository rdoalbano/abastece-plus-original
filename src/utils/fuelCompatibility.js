export const fuelLabels = { gasolina: "Gasolina", diesel: "Diesel" };

export function normalizeText(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function getCompatibleFuels(vehicle) {
  if (!vehicle) return Object.keys(fuelLabels);
  const fuel=normalizeText(vehicle.combustivel_tipo);
  if (/\bdiesel\b/.test(fuel)) return ["diesel"];
  if (/gasolina|\bflex\b|bicombustivel/.test(fuel)) return ["gasolina"];
  return [];
}
