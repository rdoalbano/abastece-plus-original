export function positiveNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const raw = String(value).trim();
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? number : null;
}
export function currency(value) {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
export function decimal(value, digits = 1) {
  return Number(value).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function localToday(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
export function summarizeMonth(history, month) {
  return history.reduce((total, item) => {
    if (String(item?.date ?? "").startsWith(month) && positiveNumber(item.amount) && positiveNumber(item.liters)) {
      total.spent += Number(item.amount);
      total.liters += Number(item.liters);
      total.count += 1;
    }
    return total;
  }, { spent: 0, liters: 0, count: 0 });
}
