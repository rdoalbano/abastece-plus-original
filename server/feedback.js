import { randomUUID } from "node:crypto";
import { InputError } from "./validation.js";

const MAX_REPORTS = 100;
const categories = new Set(["bug", "suggestion"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(value, label, min, max, multiline = false) {
  if (typeof value !== "string" || value.length > max + 100) throw new InputError(`${label} inválido.`);
  const clean = value.trim().replace(/\r\n?/g, "\n");
  if ([...clean].some(ch => {
    const point = ch.codePointAt(0);
    return (point < 32 && !(multiline && (point === 10 || point === 9))) || point === 127;
  })) throw new InputError(`${label} inválido.`);
  if (clean.length < min || clean.length > max) throw new InputError(`${label} deve ter entre ${min} e ${max} caracteres.`);
  return clean;
}

function publicReport(row) {
  return { id: row.id, category: row.category, title: row.title, description: row.description, createdAt: row.created_at };
}

export async function listFeedback(db, userId) {
  return (await db.prepare("SELECT id,category,title,description,created_at FROM feedback_reports WHERE user_id=? ORDER BY created_at DESC,id DESC")
    .all(userId)).map(publicReport);
}

export async function createFeedback(db, userId, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Report inválido.");
  if (typeof body.category !== "string" || !categories.has(body.category)) throw new InputError("Selecione bug ou sugestão.");
  const title = cleanText(body.title, "Título", 3, 120);
  const description = cleanText(body.description, "Descrição", 10, 2000, true);
  const requestId = body.requestId ?? randomUUID();
  if (typeof requestId !== "string" || !uuidPattern.test(requestId)) throw new InputError("Identificação inválida.");
  const existing = await db.prepare("SELECT * FROM feedback_reports WHERE user_id=? AND request_id=?").get(userId, requestId);
  if (existing) {
    if (existing.category !== body.category || existing.title !== title || existing.description !== description) {
      throw new InputError("Esta solicitação já foi usada. Envie um novo report.");
    }
    return { report: publicReport(existing), created: false };
  }
  if ((await db.prepare("SELECT count(*) n FROM feedback_reports WHERE user_id=?").get(userId)).n >= MAX_REPORTS) {
    throw new InputError("Limite de 100 reports por conta atingido. Exclua um report antigo antes de enviar outro.");
  }
  const id = randomUUID(), now = new Date().toISOString();
  await db.prepare("INSERT INTO feedback_reports(id,user_id,request_id,category,title,description,created_at) VALUES(?,?,?,?,?,?,?)")
    .run(id,userId,requestId,body.category,title,description,now);
  return { report: publicReport(await db.prepare("SELECT * FROM feedback_reports WHERE id=?").get(id)), created: true };
}
export async function deleteFeedback(db, userId, id) {
  return typeof id === "string" && uuidPattern.test(id) &&
    (await db.prepare("DELETE FROM feedback_reports WHERE id=? AND user_id=?").run(id,userId)).changes > 0;
}
