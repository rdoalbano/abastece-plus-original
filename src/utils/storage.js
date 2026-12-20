// Somente para importar dados da versão antiga. Novas preferências são gravadas
// por conta em /api/preferences, nunca neste armazenamento local.
const LEGACY_KEY="abastece-plus:v1";
export function loadPreferences(){
  try{const value=localStorage.getItem(LEGACY_KEY);return value?JSON.parse(value):null;}catch{return null;}
}
export function clearPreferences(){
  try{localStorage.removeItem(LEGACY_KEY);}catch{/* A importação já foi confirmada pelo servidor. */}
}
