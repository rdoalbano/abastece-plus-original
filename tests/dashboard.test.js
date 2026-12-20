import test from "node:test";
import assert from "node:assert/strict";
import { positiveNumber, localToday, summarizeMonth, decimal } from "../src/utils/dashboard.js";

test("interpreta valores decimais brasileiros e da API", () => {
  assert.equal(positiveNumber("6,19"), 6.19);
  assert.equal(positiveNumber("1.250,50"), 1250.5);
  assert.equal(positiveNumber(8.3), 8.3);
  for (const value of [0, -1, "", "abc", null, Infinity]) assert.equal(positiveNumber(value), null);
});
test("formata consumo e data local", () => {
  assert.equal(decimal(11.5), "11,5");
  assert.equal(localToday(new Date(2026, 11, 19)), "2026-12-19");
});
test("resume somente os registros válidos do mês", () => {
  const data = [
    {date: "2026-12-01", amount: 100, liters: 16},
    {date: "2026-12-18", amount: 150, liters: 24},
    {date: "2026-11-02", amount: 200, liters: 32},
    {date: "2026-12-05", amount: 0, liters: 0},
  ];
  assert.deepEqual(summarizeMonth(data, "2026-12"), {spent: 250, liters: 40, count: 2});
});
