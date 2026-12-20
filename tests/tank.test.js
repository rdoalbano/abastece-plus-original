import test from "node:test";
import assert from "node:assert/strict";
import { brandKey, vehicleTankKey, tankNumber, levelNumber, findResearchedTank, resolveTankCapacity, estimateTank, simulateTankRefill, estimateTripTopUp } from "../src/utils/tank.js";
import { getCompatibleFuels } from "../src/utils/fuelCompatibility.js";
import { catalog } from "../server/catalog.js";

const camry=catalog.versions("TOYOTA","CAMRY","a:2020")[0];
test("capacidade incluída na ficha local e identidade por ID",()=>{
  assert.equal(camry.capacidade_tanque_litros,60);
  assert.equal(vehicleTankKey(camry),"id:"+camry.id);
  assert.equal(brandKey("VW"),"volkswagen");
  assert.equal(findResearchedTank({...camry,ano:2017}),null);
});
test("prioridade da capacidade informada e restauração",()=>{
  assert.equal(resolveTankCapacity({capacityOverride:{liters:65,kind:"manual"}},camry).liters,65);
  assert.equal(resolveTankCapacity({},camry).liters,60);
  assert.equal(resolveTankCapacity({},null),null);
});
test("capacidade diferente em anos e motorizações pesquisados",()=>{
  const polo={marca:"Volkswagen",modelo:"Polo",motor:"1.0",combustivel_tipo:"Flex"};
  assert.equal(findResearchedTank({...polo,ano:2023}).liters,52);
  assert.equal(findResearchedTank({...polo,ano:2026}).liters,49);
  const corolla={marca:"Toyota",modelo:"Corolla",ano:2026,combustivel_tipo:"Flex"};
  assert.equal(findResearchedTank({...corolla,motor:"2.0"}).liters,50);
  assert.equal(findResearchedTank({...corolla,motor:"1.8",versao:"Altis Hybrid"}).liters,43);
});
test("não inventa nível nem capacidade; valida decimais",()=>{
  assert.equal(tankNumber("48,5"),48.5);
  for(const value of ["",null,0,-1,201,"65L",true]) assert.equal(tankNumber(value),null);
  assert.equal(levelNumber(0),0);
  assert.equal(levelNumber(100),100);
  assert.equal(levelNumber(null),null);
  assert.equal(levelNumber(101),null);
  assert.equal(estimateTank(null,50,6.5,8.3,11.5),null);
  assert.equal(estimateTank(60,null,6.5,8.3,11.5),null);
});
test("medidor vazio, meio e cheio, com custo e autonomia",()=>{
  assert.deepEqual(estimateTank(60,50,6.5,8.3,11.5),{capacity:60,level:50,remaining:30,missing:30,fillCost:195,urban:249.00000000000003,road:345});
  assert.equal(estimateTank(60,0,6.5,8.3,11.5).remaining,0);
  assert.equal(estimateTank(60,100,6.5,8.3,11.5).fillCost,0);
  assert.equal(estimateTank(60,50,null,null,null).fillCost,null);
});
test("abastecimento parcial e limite nominal do tanque",()=>{
  const tank=estimateTank(60,50,6.5,8.3,11.5);
  const partial=simulateTankRefill(tank,100/6.5,6.5,8.3,11.5);
  assert.ok(Math.abs(partial.total-(30+100/6.5))<1e-10);
  const full=simulateTankRefill(tank,500/6.5,6.5,8.3,11.5);
  assert.equal(full.total,60);
  assert.equal(full.added,30);
  assert.equal(full.cost,195);
  assert.equal(full.road,690);
  assert.ok(full.overflow>0);
  assert.equal(simulateTankRefill(tank,null,6.5,8.3,11.5),null);
});
test("planejamento desconta combustível presente e sinaliza paradas",()=>{
  const tank=estimateTank(60,50,6.5,8.3,11.5);
  assert.deepEqual(estimateTripTopUp(tank,20,6.5),{extra:0,cost:0,requiresStop:false});
  assert.deepEqual(estimateTripTopUp(tank,70,6.5),{extra:40,cost:260,requiresStop:true});
});
test("híbrido com combustível líquido e elétrico puro",()=>{
  assert.deepEqual(getCompatibleFuels({combustivel_tipo:"Flex / Elétrico"}),["gasolina"]);
  assert.deepEqual(getCompatibleFuels({combustivel_tipo:"Elétrico"}),[]);
});
