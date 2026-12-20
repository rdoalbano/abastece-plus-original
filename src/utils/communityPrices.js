export function parsePriceCents(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2})(?:[,.](\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents >= 100 && cents <= 3000 ? cents : null;
}

export function communityPriceAge(updatedAt, now = Date.now()) {
  const date = new Date(updatedAt);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
  if (minutes < 1) return "Agora";
  if (minutes < 60) return `Há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Há ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function isCommunityPriceOld(updatedAt, now = Date.now()) {
  return now - new Date(updatedAt).getTime() >= 48 * 60 * 60 * 1000;
}
