import { readFileSync } from "node:fs";
import { brandKey, modelKey, engineKey, fuelKey, versionKey, transmissionKey, turboKey, identityKey, findResearchedTank } from "../src/utils/tank.js";

const rows=JSON.parse(readFileSync(new URL("./catalog/vehicles.json",import.meta.url),"utf8"));
const brands=new Map(), byId=new Map(), byModel=new Map();
const compare=(a,b)=>a.localeCompare(b,"pt-BR",{numeric:true});
const key=(b,m)=>JSON.stringify([b,m]);
const period=r=>r[8]&&r[9].startsWith("REF")?"p:"+r[8]:"a:"+r[3];
for(const row of rows){
  const [,brand,model]=row;
  if(!brands.has(brand))brands.set(brand,new Set());
  brands.get(brand).add(model);
  const k=key(brand,model);
  if(!byModel.has(k))byModel.set(k,[]);
  byModel.get(k).push(row);
  byId.set("local-"+row[0],row);
}
function vehicle(row) {
  const [id,marca,modelo,ano,versao,motor,combustivel_tipo,transmissao_tipo,edicao,reference,urbano,rodoviario,tank,url]=row;
  const result={id:"local-"+id,marca,modelo,ano,versao,motor,combustivel_tipo,transmissao_tipo,
    ...(edicao?{edicaoPBEV:edicao,ano_referencia:reference.startsWith("REF")}:{}),
    consumo_catalogo:{urbano,rodoviario,fonte:edicao?`Inmetro · PBEV ${edicao}${reference==="REF_OLD"?" (tabela anterior)":""}`:"Ficha técnica · Caique Dourado / Mobiauto",url},
    capacidade_tanque_litros:tank,
    fonte_capacidade_tanque:tank?{liters:tank,kind:"catalog",label:"Ficha técnica · Caique Dourado / Mobiauto",url,version:versao}:null,
  };
  // Explicit model-year sources may fill tanks missing in the historical source.
  if(!result.ano_referencia && !tank){
    const source=findResearchedTank(result);
    if(source){result.fonte_capacidade_tanque=source;result.capacidade_tanque_litros=source.liters;}
  }
  return result;
}
export const catalog={
  brands:()=>[...brands.keys()].sort(compare),
  models:brand=>[...(brands.get(brand)||[])].sort(compare),
  periods:(brand,model)=>[...new Set((byModel.get(key(brand,model))||[]).map(period))].sort((a,b)=>Number(b.slice(2))-Number(a.slice(2))||compare(a,b)).map(id=>({id,year:Number(id.slice(2)),reference:id.startsWith("p:")})),
  versions:(brand,model,p)=>(byModel.get(key(brand,model))||[]).filter(r=>period(r)===p).map(vehicle),
  get:id=>byId.has(id)?vehicle(byId.get(id)):null,
  stats:()=>({versions:rows.length,brands:brands.size,models:byModel.size}),
  // For saved vehicles with an old ID, never guess from a similar year, engine or trim.
  match(v){
    if(!v?.marca||!v.modelo||!v.motor||!v.versao||!fuelKey(v.combustivel_tipo))return null;
    const matches=rows.filter(r=>!r[9].startsWith("REF")&&r[3]===Number(v.ano)&&brandKey(r[1])===brandKey(v.marca)&&modelKey(r[2])===modelKey(v.modelo))
      .map(vehicle).filter(r=>{
        const engine=engineKey(v.motor), fuel=fuelKey(v.combustivel_tipo), trim=versionKey(v.versao,v.modelo);
        const trans=transmissionKey(v.transmissao_tipo)||transmissionKey(v.versao);
        const rt=transmissionKey(r.transmissao_tipo)||transmissionKey(r.versao);
        return engine&&engine===engineKey(r.motor||r.versao)&&fuel===fuelKey(r.combustivel_tipo)&&
          (identityKey(r.versao)===identityKey(v.versao)||trim&&trim===versionKey(r.versao,r.modelo))&&
          !(trans&&rt&&trans!==rt)&& (turboKey(v.motor+" "+v.versao)==="turbo")===(turboKey(r.motor+" "+r.versao)==="turbo");
      });
    return matches.length===1?matches[0]:null;
  },
};
