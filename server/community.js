import { randomUUID } from "node:crypto";
import { municipalityById } from "../src/data/municipalities.js";
import { normalizeText } from "../src/utils/fuelCompatibility.js";
import { InputError } from "./validation.js";

const PAGE_SIZE = 24;
const MAX_PAGE = 1000;
const MAX_USER_REPORTS = 1000;
const RECENT_WINDOW = 7 * 24 * 60 * 60 * 1000;

function location(value) {
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d{7}$/.test(String(value))) {
    throw new InputError("Selecione um município válido.");
  }
  const city = municipalityById(value);
  if (!city) throw new InputError("Selecione um município válido.");
  return city;
}

function cleanText(value, label, min, max) {
  if (typeof value !== "string" || [...value].some(ch => ch.codePointAt(0) < 32 || ch.codePointAt(0) === 127)) {
    throw new InputError(`${label} inválido.`);
  }
  const text = value.trim().replace(/\s+/gu, " ");
  if (text.length < min || text.length > max || (min > 0 && !/[\p{L}\p{N}]/u.test(text))) {
    throw new InputError(`${label} deve ter entre ${min} e ${max} caracteres.`);
  }
  return text;
}

// Chave somente para consolidar publicações do MESMO motorista.
// Não deduz que postos da mesma rede são o mesmo estabelecimento.
function identity(value) {
  return normalizeText(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function fuelOf(value="gasolina"){
  if(!["gasolina","diesel"].includes(value))throw new InputError("Selecione gasolina ou diesel.");
  return value;
}
function cleanReport(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Publicação inválida.");
  const city = location(body.municipalityId);
  const stationName = cleanText(body.stationName, "Nome do posto", 2, 100);
  const reference = cleanText(body.reference ?? "", "Bairro ou referência", 0, 100);
  if (!Number.isInteger(body.priceCents) || body.priceCents < 100 || body.priceCents > 3000) {
    throw new InputError("Informe um preço por litro entre R$ 1,00 e R$ 30,00.");
  }
  return { city, fuel:fuelOf(body.fuel), stationName, stationKey: identity(stationName), reference, referenceKey: identity(reference), priceCents: body.priceCents };
}

function publicReport(row, viewerId) {
  const city = municipalityById(row.municipality_id);
  return {
    id: row.id,
    municipalityId: row.municipality_id,
    fuel: row.fuel,
    municipality: city?.name ?? null,
    uf: city?.uf ?? null,
    stationName: row.station_name,
    reference: row.reference,
    priceCents: row.price_cents,
    updatedAt: row.updated_at,
    mine: row.user_id === viewerId,
  };
}

export async function listCommunityPrices(db, viewerId, query) {
  const city = location(query.municipalityId);
  const sort = query.sort ?? "recent";
  if (sort !== "recent" && sort !== "price") throw new InputError("Ordenação inválida.");
  const page = query.page == null ? 1 : Number(query.page);
  if (query.page != null && typeof query.page !== "string" || !Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new InputError("Página inválida.");
  }
  const order = sort === "price" ? "price_cents ASC, updated_at DESC, id DESC" : "updated_at DESC, id DESC";
  const cutoff = new Date(Date.now() - RECENT_WINDOW).toISOString();
  const rows = await db.prepare(`SELECT * FROM station_price_reports
    WHERE municipality_id=? AND fuel=? AND updated_at>=?
    ORDER BY ${order} LIMIT ? OFFSET ?`).all(city.id, fuelOf(query.fuel), cutoff, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  return {
    municipality: city,
    page,
    reports: rows.slice(0, PAGE_SIZE).map(row => publicReport(row, viewerId)),
    hasMore: page < MAX_PAGE && rows.length > PAGE_SIZE,
  };
}
export async function publishCommunityPrice(db, userId, body) {
  const report = cleanReport(body);
  const existing = await db.prepare(`SELECT id FROM station_price_reports
    WHERE user_id=? AND municipality_id=? AND fuel=? AND station_key=? AND reference_key=?`)
    .get(userId, report.city.id, report.fuel, report.stationKey, report.referenceKey);
  if (!existing && (await db.prepare("SELECT count(*) AS n FROM station_price_reports WHERE user_id=?").get(userId)).n >= MAX_USER_REPORTS) {
    throw new InputError("Você atingiu o limite de publicações. Exclua contribuições antigas antes de publicar outra.");
  }
  const id = existing?.id ?? randomUUID();
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT INTO station_price_reports(id,user_id,municipality_id,fuel,station_name,station_key,reference,reference_key,price_cents,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,municipality_id,fuel,station_key,reference_key)
    DO UPDATE SET station_name=excluded.station_name,reference=excluded.reference,price_cents=excluded.price_cents,updated_at=excluded.updated_at
  `).run(id, userId, report.city.id, report.fuel, report.stationName, report.stationKey, report.reference, report.referenceKey, report.priceCents, now, now);
  return { report: publicReport(await db.prepare("SELECT * FROM station_price_reports WHERE id=?").get(id), userId), updated: !!existing };
}
export async function deleteCommunityPrice(db, userId, id) {
  return (await db.prepare("DELETE FROM station_price_reports WHERE id=? AND user_id=?").run(id, userId)).changes > 0;
}
export async function exportCommunityPrices(db, userId) {
  return (await db.prepare("SELECT * FROM station_price_reports WHERE user_id=? ORDER BY updated_at DESC").all(userId))
    .map(row => ({ ...publicReport(row, userId), createdAt: row.created_at }));
}

export async function rankCommunityPrices(db,viewerId,query){
  const city=location(query.municipalityId);
  const cutoff=new Date(Date.now()-RECENT_WINDOW).toISOString();
  const rows=(await db.query(`
    WITH recent AS (
      SELECT *,row_number() OVER(PARTITION BY station_key,reference_key,CASE WHEN reference_key='' THEN id ELSE '' END
        ORDER BY updated_at DESC,id DESC) AS newest
      FROM station_price_reports WHERE municipality_id=$1 AND updated_at>=$2 AND fuel=$3
    )
    SELECT * FROM recent WHERE newest=1 ORDER BY price_cents,updated_at DESC,id LIMIT 20
  `,[city.id,cutoff,fuelOf(query.fuel)])).rows;
  return {municipality:city,reports:rows.map((row,index)=>({...publicReport(row,viewerId),rank:index+1}))};
}
