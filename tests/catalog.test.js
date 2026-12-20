import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../server/catalog.js";
import { cleanPreferences } from "../server/validation.js";
import { getCompatibleFuels, fuelLabels } from "../src/utils/fuelCompatibility.js";

test("percorre todos os registros do catálogo sem internet, IDs únicos, dados válidos",()=>{
  const ids=new Set(),brands=catalog.brands();let pairs=0,tanks=0;
  for(const brand of brands)for(const model of catalog.models(brand))for(const period of catalog.periods(brand,model)){
    const vehicles=catalog.versions(brand,model,period.id);
    assert.ok(vehicles.length);
    for(const v of vehicles){
      assert.equal(v.marca,brand);assert.equal(v.modelo,model);assert.ok(!ids.has(v.id));ids.add(v.id);
      assert.equal(catalog.get(v.id).id,v.id);
      assert.ok(getCompatibleFuels(v).length===1);
      assert.equal(v.ano_referencia===true,period.reference);
      assert.equal(v.ano,period.year);
      const c=v.consumo_catalogo;
      assert.match(c.url,/^https?:\/\//);
      for (const value of [c.urbano,c.rodoviario])assert.ok(value===null||value>=1&&value<=100);
      if(c.urbano&&c.rodoviario)pairs++;
      if(v.capacidade_tanque_litros){tanks++;assert.ok(v.capacidade_tanque_litros>=5&&v.capacidade_tanque_litros<=200);assert.ok(v.fonte_capacidade_tanque);}
    }
  }
  assert.equal(ids.size,catalog.stats().versions);assert.ok(ids.size>24000);assert.ok(tanks>19000);assert.ok(pairs>8000);
  for(const b of ["TOYOTA","VOLKSWAGEN","CHEVROLET","FIAT","HONDA","HYUNDAI","FORD","RENAULT","NISSAN","JEEP"])assert.ok(brands.includes(b));
});
test("Camry 2020, Amarok Diesel 2025, e referências recentes com ano separado",()=>{
  const camry=catalog.versions("TOYOTA","CAMRY","a:2020")[0];
  assert.equal(camry.capacidade_tanque_litros,60);
  assert.equal(camry.consumo_catalogo.urbano,8.3);assert.equal(camry.consumo_catalogo.rodoviario,11.5);
  const amarok=catalog.versions("VOLKSWAGEN","AMAROK","a:2025");
  assert.ok(amarok.some(v=>v.combustivel_tipo==="Diesel"&&v.capacidade_tanque_litros===80&&v.consumo_catalogo.urbano>0));
  const mobi=catalog.versions("FIAT","MOBI","p:2026");
  assert.ok(mobi.some(v=>v.ano_referencia&&v.edicaoPBEV===2026&&v.consumo_catalogo.urbano===14&&v.consumo_catalogo.rodoviario===15.1));
  assert.equal(catalog.versions("TOYOTA","CAMRY","a:2099").length,0);
  assert.equal(catalog.get("unknown"),null);
  assert.equal(catalog.versions("VOLKSWAGEN","TIGUAN","p:2016").length,2);
});
test("catálogo migra Camry anterior sem recorrer a outro ano, combustível ou motor",()=>{
  const v={marca:"Toyota",modelo:"Camry",ano:2020,versao:"XLE",motor:"3.5-24V",combustivel_tipo:"Gasolina",transmissao_tipo:"Automática"};
  assert.equal(catalog.match(v).consumo_catalogo.rodoviario,11.5);
  for(const patch of [{ano:2099},{motor:"2.0"},{combustivel_tipo:"Diesel"},{versao:"Outro"}])assert.equal(catalog.match({...v,...patch}),null);
});
test("preferências legadas são limpas sem perder veículo nem leitura",()=>{
  assert.deepEqual(Object.keys(fuelLabels),["gasolina","diesel"]);
  const v={id:"old",marca:"Fiat",modelo:"Uno",ano:2012,combustivel_tipo:"Gasolina / Etanol"};
  const p=cleanPreferences({selectedVehicle:v,fuelPreference:"etanol",manualPrices:{gasolina:"6",etanol:"4"},manualConsumption:{'["old","etanol"]':{urban:3},'["old","gasolina"]':{urban:10}},tankProfiles:{"id:old":{level:25}}});
  assert.equal(p.selectedVehicle.id,"old");assert.equal(p.selectedVehicle.combustivel_tipo,"Flex");assert.equal(p.fuelPreference,"gasolina");assert.equal(p.tankProfiles["id:old"].level,25);
  assert.equal(p.manualPrices.etanol,undefined);assert.equal(p.manualConsumption['["old","etanol"]'],undefined);
  assert.deepEqual(getCompatibleFuels({...v,combustivel_tipo:"Etanol"}),[]);
});
