import test from "node:test";
import assert from "node:assert/strict";
import { calculateRealConsumption } from "../src/utils/realConsumption.js";
const record=(n,odometer,liters,fullTank,fuel="gasolina",id="a")=>({vehicle:{id},date:"2026-01-"+String(n).padStart(2,"0"),odometer,liters,amount:liters*6,fullTank,fuel});
test("calcula consumo real incluindo abastecimentos parciais e excluindo tanque inicial",()=>{
  const result=calculateRealConsumption([record(1,1000,40,true),record(2,1200,15,false),record(3,1400,25,true),record(4,1800,40,true)],"a");
  assert.equal(result[0].distance,800);assert.equal(result[0].liters,80);assert.equal(result[0].kmPerLiter,10);assert.equal(result[0].costPerKm,0.6);assert.equal(result[0].intervals,2);
});
test("não mistura tipos de combustível, veículos nem sequência sem odômetro",()=>{
  assert.deepEqual(calculateRealConsumption([record(1,1000,40,true),record(2,1200,15,false,"etanol"),record(3,1400,25,true)],"a"),[]);
  assert.deepEqual(calculateRealConsumption([record(1,1000,40,true),record(2,null,15,false),record(3,1400,25,true)],"a"),[]);
  assert.deepEqual(calculateRealConsumption([record(1,1000,40,true,"gasolina","b"),record(2,1400,40,true)],"a"),[]);
});
