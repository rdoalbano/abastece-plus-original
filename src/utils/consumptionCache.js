let memoryCache = [];

const CACHE_DURATION = 30 * 24 * 60 * 60 * 1000;

const EMPTY_CACHE_DURATION = 24 * 60 * 60 * 1000;

const MAX_ENTRIES = 100;

// ========================================
// RECUPERAR O CACHE
// ========================================

function readCache() { return memoryCache; }

// ========================================
// VERIFICAR VALIDADE DO CACHE
// ========================================

function isValidEntry(entry) {
  return (
    entry !== null &&
    typeof entry === "object" &&
    typeof entry.vehicleId === "string" &&
    Number.isFinite(entry.expiresAt) &&
    entry.expiresAt > Date.now() &&
    (
      entry.data === null ||
      (
        typeof entry.data === "object" &&
        !Array.isArray(entry.data)
      )
    )
  );
}

// ========================================
// VERIFICAR SE EXISTE CONSUMO VÁLIDO
// ========================================

function hasValidConsumption(data) {
  if (!data) return false;

  return ["gasolina", "etanol"].some((fuel) => {
    const urban = data[`consumo_cidade_${fuel}`];
    const road = data[`consumo_estrada_${fuel}`];

    return (
      Number.isFinite(urban) &&
      Number.isFinite(road) &&
      urban > 0 &&
      road > 0
    );
  });
}

// ========================================
// BUSCAR CONSUMO NO CACHE
// ========================================

export function getCachedConsumption(vehicleId) {
  const cache = readCache();

  return (
    cache.find(
      (entry) =>
        isValidEntry(entry) &&
        entry.vehicleId === vehicleId,
    ) ?? null
  );
}

// ========================================
// SALVAR CONSUMO NO CACHE
// ========================================

export function saveCachedConsumption(vehicleId, data, tankCapacity = null) {
  if (typeof vehicleId !== "string" || !vehicleId) {
    return;
  }

  if (
    data !== null &&
    (typeof data !== "object" || Array.isArray(data))
  ) {
    return;
  }

  try {
    const now = Date.now();

    const duration = hasValidConsumption(data)
      ? CACHE_DURATION
      : EMPTY_CACHE_DURATION;

    const cache = readCache().filter(
      (entry) =>
        isValidEntry(entry) &&
        entry.vehicleId !== vehicleId,
    );

    const newEntry = {
      vehicleId,
      data,
      tankCapacity,
      savedAt: now,
      expiresAt: now + duration,
    };

    const updatedCache = [
      newEntry,
      ...cache,
    ].slice(0, MAX_ENTRIES);

    memoryCache = updatedCache;
  } catch (error) {
    console.error("Erro ao salvar cache:", error);
  }
}

// ========================================
// LIMPAR CACHE DE CONSUMO
// ========================================

export function clearConsumptionCache() {
  try {
    memoryCache = [];
  } catch (error) {
    console.error("Erro ao limpar cache:", error);
  }
}
