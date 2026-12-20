// Leitura/remoção do histórico legado, após importação explícita.
// O novo histórico é gerenciado exclusivamente pelos endpoints autenticados.
const LEGACY_KEY="abastece-plus:fuel-history:v1";
export function loadFuelHistory(){
  try{const value=JSON.parse(localStorage.getItem(LEGACY_KEY)||"[]");return Array.isArray(value)?value:[];}catch{return [];}
}
export function clearFuelHistory(){
  try{localStorage.removeItem(LEGACY_KEY);}catch{/* A importação já foi confirmada pelo servidor. */}
}
