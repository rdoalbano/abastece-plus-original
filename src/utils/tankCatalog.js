import { brandKey } from "./tank.js";

// Vite emite arquivos JSON independentes. Somente a marca selecionada é baixada;
// não há consulta externa a cada seleção nem aumento do bundle JavaScript inicial.
const sources = import.meta.glob("../data/tanks/*.json", { query:"?url&no-inline", import:"default", eager:true });
const cache = new Map();

export async function loadTankCatalog(brand) {
  const key=brandKey(brand), url=sources[`../data/tanks/${key}.json`];
  if (!url) return {};
  if (!cache.has(key)) {
    const request=fetch(url,{signal:AbortSignal.timeout(10000)})
      .then(response=>{if(!response.ok)throw new Error("Base de tanques indisponível");return response.json();})
      .catch(error=>{cache.delete(key);throw error;});
    cache.set(key,request);
  }
  return cache.get(key);
}
