import { municipalityById } from "../src/data/municipalities.js";
import { states } from "../src/data/states.js";
import { getCompatibleFuels, normalizeText } from "../src/utils/fuelCompatibility.js";

export class InputError extends Error {}
export const fail = message => { throw new InputError(message); };
const obj = value => value != null && typeof value === "object" && !Array.isArray(value);
const safeKey = key => typeof key === "string" && key.length <= 300 && !["__proto__", "constructor", "prototype"].includes(key);
const text = (value, max=150) => typeof value === "string" ? value.slice(0,max) : "";
const finite = (v,min,max) => typeof v==="number" && Number.isFinite(v) && v>=min && v<=max;
const fuels = ["gasolina","diesel"];
const dateISO = val => typeof val==="string" && /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(Date.parse(val+"T00:00:00Z")) && new Date(val+"T00:00:00Z").toISOString().slice(0,10)===val;
const instant = value => typeof value==="string" && value.length<=40 && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
function safeUrl(value) {
  try { const u=new URL(value); return ["https:","http:"].includes(u.protocol) && !u.username && !u.password ? u.href.slice(0,2000) : null; } catch { return null; }
}
function tankSource(value) {
  if (!obj(value) || !finite(value.liters,5,200) || !["manual","reference","api","researched","catalog"].includes(value.kind)) return null;
  return {liters:value.liters,kind:value.kind,label:text(value.label,240),url:safeUrl(value.url),version:text(value.version,150)||null};
}

export function cleanVehicle(value) {
  if (value == null) return null;
  if (!obj(value) || !text(value.marca).trim() || !text(value.modelo).trim() || !finite(Number(value.ano),1900,2100) || !Number.isInteger(Number(value.ano))) fail("Dados do veículo inválidos.");
  const v={};
  for(const key of ["id","marca","modelo","motor","versao","categoria","tipo_propulsao","combustivel_tipo","transmissao_tipo","direcao_assistida_tipo"]) {
    if (value[key] != null) v[key]=text(String(value[key]),150);
  }
  if (!v.id || !safeKey(v.id)) fail("Identificação do veículo inválida.");
  v.ano=Number(value.ano);
  const fuels=getCompatibleFuels(v);
  const raw=normalizeText(v.combustivel_tipo);
  v.combustivel_tipo=fuels[0]==="diesel"?"Diesel":fuels[0]==="gasolina"?(/flex|bicombustivel|etanol|alcool/.test(raw)?"Flex":"Gasolina"):"Não suportado";
  if(finite(Number(value.transmissao_marchas),1,20)) v.transmissao_marchas=Number(value.transmissao_marchas);
  if(typeof value.ar_condicionado==="boolean") v.ar_condicionado=value.ar_condicionado;
  const source=tankSource(value.fonte_capacidade_tanque);
  if(source) { v.fonte_capacidade_tanque=source; v.capacidade_tanque_litros=source.liters; }
  else if(finite(value.capacidade_tanque_litros,5,200)) v.capacidade_tanque_litros=value.capacidade_tanque_litros;
  if(Number.isInteger(value.edicaoPBEV)&&finite(value.edicaoPBEV,2009,2100)) {
    v.edicaoPBEV=value.edicaoPBEV;
    v.ano_referencia=value.ano_referencia===true;
  }
  if(obj(value.consumo_catalogo)) {
    const c=value.consumo_catalogo;
    v.consumo_catalogo={urbano:finite(c.urbano,1,100)?c.urbano:null,rodoviario:finite(c.rodoviario,1,100)?c.rodoviario:null,fonte:text(c.fonte,200),url:safeUrl(c.url)};
  }
  return v;
}
function valueText(value) { return typeof value==="number" && Number.isFinite(value) ? String(value) : text(value,32); }
function mapOf(value, mapper) {
  const result=Object.create(null);
  if(!obj(value)) return result;
  const entries=Object.entries(value);
  if(entries.length>500) fail("Limite de preferências atingido.");
  for(const [key,item] of entries) if(safeKey(key)) result[key]=mapper(item,key);
  return result;
}
export function cleanPreferences(value) {
  if(!obj(value)) fail("Preferências inválidas.");
  const selectedVehicle=cleanVehicle(value.selectedVehicle);
  const accepted=value.acceptedEstimate;
  // Previous PBEV reference already explicitly accepted by the driver.
  if(selectedVehicle&&!selectedVehicle.consumo_catalogo&&obj(accepted)&&
    normalizeText(accepted.combustivel)===value.fuelPreference&&fuels.includes(value.fuelPreference)&&
    normalizeText(accepted.marca)===normalizeText(selectedVehicle.marca)&&
    normalizeText(accepted.modelo)===normalizeText(selectedVehicle.modelo)&&
    finite(accepted.consumoUrbano,1,100)&&finite(accepted.consumoRodoviario,1,100)){
    const canon=x=>normalizeText(x).replace(/[^a-z0-9]/g,"");
    const direct=canon(accepted.motor)===canon(selectedVehicle.motor)&&canon(accepted.versao)===canon(selectedVehicle.versao);
    const inverted=canon(accepted.motor)===canon(selectedVehicle.versao)&&canon(accepted.versao)===canon(selectedVehicle.motor);
    if((direct||inverted)&&accepted.motor&&accepted.versao){
      selectedVehicle.consumo_catalogo={urbano:accepted.consumoUrbano,rodoviario:accepted.consumoRodoviario,fonte:"Referência PBEV 2026 aceita anteriormente",url:"https://www.gov.br/inmetro/pt-br/assuntos/regulamentacao/avaliacao-da-conformidade/programa-brasileiro-de-etiquetagem/tabelas-de-eficiencia-energetica/veiculos-automotivos-pbe-veicular"};
      selectedVehicle.edicaoPBEV=2026;selectedVehicle.ano_referencia=true;
    }
  }
  const manualPrices=Object.fromEntries(fuels.map(f=>[f,valueText(value.manualPrices?.[f])]));
  return {
    selectedVehicle,
    amount:valueText(value.amount),
    fuelPreference:fuels.includes(value.fuelPreference)?value.fuelPreference:(getCompatibleFuels(value.selectedVehicle)[0]??""),
    state:Object.hasOwn(states,value.state)?value.state:"ce",
    communityMunicipalityId:municipalityById(value.communityMunicipalityId)?.id??null,
    manualPrices,
    manualConsumption:Object.fromEntries(Object.entries(mapOf(value.manualConsumption,item=>({urban:valueText(item?.urban),road:valueText(item?.road)}))).filter(([k])=>{try{return fuels.includes(JSON.parse(k)?.[1]);}catch{return false;}})),
    tankProfiles:mapOf(value.tankProfiles,item=>({
      level:finite(item?.level,0,100)?item.level:null,
      updatedAt:instant(item?.updatedAt),capacityOverride:tankSource(item?.capacityOverride),
    })),
  };
}

export function cleanRecord(value,{legacy=false}={}) {
  if(!obj(value) || !safeKey(value.id) || !/^[a-zA-Z0-9._:-]{1,150}$/.test(value.id)) fail("Identificação do abastecimento inválida.");
  if(!dateISO(value.date) || value.date<"1900-01-01" || value.date>new Date(Date.now()+86400000).toISOString().slice(0,10)) fail("Data de abastecimento inválida.");
  if(!(fuels.includes(value.fuel)||legacy&&value.fuel==="etanol") || !finite(value.amount,0.01,100000) || !finite(value.pricePerLiter,0.01,1000)) fail("Informe valores positivos de abastecimento e combustível válido.");
  const liters=value.amount/value.pricePerLiter;
  if(!finite(liters,0.00001,5000)) fail("Quantidade de combustível fora do limite.");
  // Histórico guarda uma fotografia do veículo, não dados pessoais ou endereços.
  let vehicle=null;
  if(value.vehicle != null) {
    const v=value.vehicle;
    if(!obj(v)||!safeKey(v.id)||!text(v.marca).trim()||!text(v.modelo).trim()||!Number.isInteger(Number(v.ano))||!finite(Number(v.ano),1900,2100)) fail("Veículo do abastecimento inválido.");
    vehicle={id:v.id,marca:text(v.marca),modelo:text(v.modelo),ano:Number(v.ano),motor:text(v.motor)};
    if(typeof v.combustivel_tipo==="string") {
      if(!(legacy&&value.fuel==="etanol")&&!getCompatibleFuels(v).includes(value.fuel)) fail("Combustível incompatível com o veículo.");
      vehicle.combustivel_tipo=text(v.combustivel_tipo);
    }
  }
  const odometer=value.odometer==null?null:value.odometer;
  if(odometer!=null && (!Number.isInteger(odometer)||!finite(odometer,0,2000000))) fail("Quilometragem inválida.");
  return {id:value.id,date:value.date,createdAt:instant(value.createdAt)||new Date().toISOString(),vehicle,fuel:value.fuel,amount:value.amount,pricePerLiter:value.pricePerLiter,liters,odometer,fullTank:Boolean(vehicle&&odometer!=null&&value.fullTank===true)};
}
