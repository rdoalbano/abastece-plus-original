import { normalizeText } from "./fuelCompatibility.js";
import { researchedTanks } from "../data/tankSources.js";

export function identityKey(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, "");
}
export function brandKey(brand) {
  const key = identityKey(brand);
  return ({ vw: "volkswagen", gm: "chevrolet", gmchevrolet: "chevrolet" })[key] ?? key;
}
export function modelKey(model) {
  return identityKey(model);
}
export function vehicleTankKey(vehicle) {
  if (!vehicle) return "";
  return vehicle.id != null ? `id:${vehicle.id}` : JSON.stringify([brandKey(vehicle.marca),modelKey(vehicle.modelo),Number(vehicle.ano),identityKey(vehicle.versao),identityKey(vehicle.motor),identityKey(vehicle.combustivel_tipo),identityKey(vehicle.transmissao_tipo)]);
}
export function tankNumber(value) {
  if (value === "" || value == null || !["number","string"].includes(typeof value)) return null;
  if (typeof value === "string" && !/^\s*\d+(?:[.,]\d+)?\s*$/.test(value)) return null;
  const n=Number(String(value).replace(",","."));
  return Number.isFinite(n) && n >= 5 && n <= 200 ? n : null;
}
export function levelNumber(value) {
  if (value == null || value === "" || !["string","number"].includes(typeof value)) return null;
  const n=Number(value);
  return Number.isFinite(n) && n>=0 && n<=100 ? n : null;
}
export function engineKey(value) {
  const match=normalizeText(value).match(/(?:^|[^\d])(\d{1,2})[.,](\d)(?!\d)/);
  return match ? `${Number(match[1])}.${match[2]}` : "";
}
export function fuelKey(value) {
  const t=normalizeText(value);
  if (/\bdiesel\b/.test(t)) return "diesel";
  if (/\bflex\b|bicombustivel/.test(t) || /etanol|alcool/.test(t) && /gasolina/.test(t)) return "flex";
  if (/gasolina/.test(t)) return "gasolina";
  if (/etanol|alcool/.test(t)) return "etanol";
  if (/eletric/.test(t)) return "eletrico";
  return "";
}
export function transmissionKey(value) {
  const text=normalizeText(value);
  if (/\b(?:cvt|ecvt|e-cvt)\b/.test(text)) return "cvt";
  if (/^a-\d+$|^am-\d+$|\b(?:aut|auto|automatico|automatica|at|dsg|dct|amt|automatizado|automatizada)\b/.test(text)) return "auto";
  if (/^m-\d+$|\b(?:manual|mec|mt|mecanica|mecanico)\b/.test(text)) return "manual";
  return "";
}
export function turboKey(value) {
  const text=normalizeText(value);
  if (/turbo|tsi|tci|tdi|tce|ecoboost|tjet|\b\d{1,2}[.,]\d+t\b/.test(text)) return "turbo";
  if (/aspirad[oa]|mpi|\bna\b/.test(text)) return "aspirado";
  return "";
}
export function versionKey(value, model) {
  // Keep trim words, body style and drive layout. Remove only engine displacement,
  // valve/cylinder count, fuel and gearbox tokens; avoid fuzzy matching.
  let text=normalizeText(value).replace(/\d{1,2}[.,]\d(?:t)?\b/g," ").replace(/\b(?:v\d{1,2}|\d{1,2}v)\b/g," ");
  text=text.replace(/\b(?:flex|gasolina|etanol|alcool|diesel|aut|auto|automatico|automatica|manual|mt|at|cvt|mec|dsg|dct|tsi|tci|tdi|turbo|mpi)\b/g," ");
  const key=identityKey(text);
  const modelId=modelKey(model);
  return (modelId && key.startsWith(modelId)) ? key.slice(modelId.length) : key;
}
function sourceFrom(row, kind) {
  return { liters: row.liters, kind, label: row.source, url: row.url ?? null, version: row.version ?? null };
}
export function findResearchedTank(vehicle) {
  if (!vehicle) return null;
  const brand=brandKey(vehicle.marca), model=modelKey(vehicle.modelo), year=Number(vehicle.ano),
    engine=engineKey(vehicle.motor), version=identityKey(vehicle.versao), fuel=fuelKey(vehicle.combustivel_tipo);
  const matches=researchedTanks.filter(rule =>
    rule.brand===brand && (rule.models ?? [rule.model]).includes(model) && rule.years.includes(year) &&
    (!rule.engine && !rule.engines || (rule.engines ?? [rule.engine]).includes(engine)) &&
    (!rule.fuel || rule.fuel===fuel) && (!rule.versionIncludes || version.includes(rule.versionIncludes)) &&
    (!rule.excludeVersion || (version && !version.includes(rule.excludeVersion))));
  if (!matches.length || new Set(matches.map(m=>m.liters)).size!==1) return null;
  return sourceFrom(matches[0],"researched");
}
export function resolveTankCapacity(profile, vehicle) {
  if (profile?.capacityOverride && tankNumber(profile.capacityOverride.liters)!==null) return profile.capacityOverride;
  const source=vehicle?.fonte_capacidade_tanque;
  if (source && !["manual","reference"].includes(source.kind) && tankNumber(source.liters)!==null) return source;
  const researched=findResearchedTank(vehicle);
  if (researched) return researched;
  const liters=tankNumber(vehicle?.capacidade_tanque_litros);
  if (!source && liters!==null) return {liters,kind:"catalog",label:"Ficha salva anteriormente",url:null};
  return null;
}
export function estimateTank(capacity, level, price, urban, road) {
  const liters=tankNumber(capacity), pct=levelNumber(level);
  if (liters===null || pct===null) return null;
  const remaining=liters*pct/100, missing=Math.max(0,liters-remaining);
  const product=(n,m)=>Number.isFinite(m)&&m>0 ? n*m : null;
  return {capacity:liters,level:pct,remaining,missing,fillCost:product(missing,price),urban:product(remaining,urban),road:product(remaining,road)};
}
export function simulateTankRefill(tank, requestedLiters, price, urban, road) {
  if (!tank || !Number.isFinite(requestedLiters) || requestedLiters<0) return null;
  const added=Math.min(requestedLiters,tank.missing), total=Math.min(tank.capacity,tank.remaining+added);
  const product=(n,m)=>Number.isFinite(m)&&m>0 ? n*m : null;
  return {added,total,overflow:Math.max(0,requestedLiters-added),cost:product(added,price),urban:product(total,urban),road:product(total,road)};
}
export function estimateTripTopUp(tank, tripLiters, price) {
  if (!tank || !Number.isFinite(tripLiters) || tripLiters<0) return null;
  const extra=Math.max(0,tripLiters-tank.remaining);
  return {extra,cost:Number.isFinite(price)&&price>0?extra*price:null,requiresStop:tripLiters>tank.capacity};
}
