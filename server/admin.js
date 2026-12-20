import { InputError } from "./validation.js";
import { municipalityById } from "../src/data/municipalities.js";
import { limiter } from "./auth.js";
import { setupAdminUsers } from "./adminUsers.js";
import { readAccountState } from "./accountModeration.js";

const statuses = ["pending", "reviewing", "resolved"];
const priorities = ["low", "normal", "high"];
const categories = ["bug", "suggestion"];
const fuels = ["gasolina", "diesel"];
const PAGE_SIZE = 25;

function option(value, allowed, label) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !allowed.includes(value)) throw new InputError(label + " inválido.");
  return value;
}
function date(value) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError("Data inválida.");
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0,10) !== value) throw new InputError("Data inválida.");
  return parsed;
}
function filters(query, schema, dateColumn) {
  const params = [], clauses = [];
  const add = (column, operator, value) => {
    params.push(value);
    clauses.push(column + " " + operator + " $" + params.length);
  };
  for (const [field, column, values, label] of schema) {
    const v = option(query[field], values, label);
    if (v) add(column, "=", v);
  }
  if(query.userId!==undefined&&query.userId!==""){
    if(typeof query.userId!=="string"||!(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i).test(query.userId))throw new InputError("Identificação de usuário inválida.");
    add("r.user_id","=",query.userId);
  }
  const from = date(query.from), to = date(query.to);
  if (from && to && from > to) throw new InputError("O início deve ser anterior ao fim.");
  if (from) add(dateColumn, ">=", from.toISOString());
  if (to) add(dateColumn, "<", new Date(+to + 86400000).toISOString());
  const page = query.page === undefined ? 1 : Number(query.page);
  if (query.page !== undefined && (typeof query.page !== "string" || !/^\d+$/.test(query.page)) || !Number.isInteger(page) || page < 1 || page > 1000000) throw new InputError("Página inválida.");
  return {params, page, where: clauses.length ? " WHERE " + clauses.join(" AND ") : ""};
}
async function list(db, query, {from, columns, schema, dateColumn, map = x => x}) {
  const {params, page, where} = filters(query,schema,dateColumn);
  const {rows:[{total}]} = await db.query("SELECT count(*) AS total " + from + where,params);
  const {rows} = await db.query("SELECT " + columns + " " + from + where +
    " ORDER BY " + dateColumn + " DESC,r.id DESC LIMIT $" + (params.length+1) + " OFFSET $" + (params.length+2),
    [...params,PAGE_SIZE,(page-1)*PAGE_SIZE]);
  return {items:rows.map(map),total:Number(total),page,pageSize:PAGE_SIZE};
}
function idOf(req) {
  const id = req.params.id;
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) throw new InputError("Identificação inválida.");
  return id;
}
export async function setAdmin(db, username, grant) {
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) throw new InputError("Nome de usuário inválido.");
  return db.transaction(async () => {
    const user = await db.prepare("SELECT id FROM users WHERE username=? FOR UPDATE").get(username);
    if (!user) throw new InputError("Conta não encontrada. Crie a conta pelo aplicativo primeiro.");
    if(grant&&(await readAccountState(db,user.id)).restricted)throw new InputError("Regularize a conta antes de conceder acesso administrativo.");
    const result = grant
      ? await db.prepare("INSERT INTO admin_users(user_id) VALUES(?) ON CONFLICT DO NOTHING").run(user.id)
      : await db.prepare("DELETE FROM admin_users WHERE user_id=?").run(user.id);
    // Invalidate sessions on permission changes: re-login is required.
    if (result.changes) await db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
    return Boolean(result.changes);
  });
}

export function setupAdmin(app, db, {verifyCurrent}) {
  // Mounted AFTER the existing session authentication middleware.
  app.use("/api/admin", async (req,res,next) => {
    if (!await db.prepare("SELECT user_id FROM admin_users WHERE user_id=?").get(req.user.id))
      return res.status(403).json({error:"Esta conta não tem permissão administrativa."});
    next();
  });
  const writer = limiter({windowMs:60000,max:40,key:req=>req.user.id});
  setupAdminUsers(app,db,{writer,verifyCurrent});
  app.get("/api/admin/me", (req,res) => res.json({user:req.user}));
  app.get("/api/admin/overview", async (_req,res) => {
    const {rows:[reports]} = await db.query(`SELECT count(*) AS total,
      count(*) FILTER(WHERE category='bug') AS bugs,
      count(*) FILTER(WHERE category='suggestion') AS suggestions,
      count(*) FILTER(WHERE status='pending') AS pending,
      count(*) FILTER(WHERE status='reviewing') AS reviewing,
      count(*) FILTER(WHERE status='resolved') AS resolved
      FROM feedback_reports`);
    const {rows:[metrics]} = await db.query(`SELECT
      (SELECT count(*) FROM users) AS users,
      (SELECT count(*) FROM station_price_reports) AS publications,
      (SELECT count(*) FROM station_price_reports WHERE updated_at >= $1) AS "recentPublications"`,
      [new Date(Date.now()-7*86400000).toISOString()]);
    res.json({...reports,...metrics});
  });
  app.get("/api/admin/reports", async (req,res) => res.json(await list(db,req.query,{
    from:"FROM feedback_reports r JOIN users u ON r.user_id=u.id",
    columns:`r.id,r.category,r.title,r.description,r.status,r.priority,r.admin_note AS "adminNote",
      r.created_at AS "createdAt",r.reviewed_at AS "reviewedAt",r.user_id AS "userId",u.username`,
    schema:[["category","r.category",categories,"Categoria"],["status","r.status",statuses,"Status"],["priority","r.priority",priorities,"Prioridade"]],
    dateColumn:"r.created_at"
  })));
  app.patch("/api/admin/reports/:id", writer, async (req,res) => {
    const {status,priority,adminNote} = req.body ?? {};
    if (!statuses.includes(status)||!priorities.includes(priority)||typeof adminNote!=="string"||adminNote.length>4000||adminNote.includes("\0"))
      throw new InputError("Status, prioridade ou anotação inválida.");
    const result = await db.prepare("UPDATE feedback_reports SET status=?,priority=?,admin_note=?,reviewed_at=now() WHERE id=?")
      .run(status,priority,adminNote.trim(),idOf(req));
    if (!result.changes) return res.status(404).json({error:"Report não encontrado."});
    res.json({ok:true});
  });
  app.delete("/api/admin/reports/:id", writer, async (req,res) => {
    const result = await db.prepare("DELETE FROM feedback_reports WHERE id=?").run(idOf(req));
    if (!result.changes) return res.status(404).json({error:"Report não encontrado."});
    res.json({ok:true});
  });
  app.get("/api/admin/community", async (req,res) => res.json(await list(db,req.query,{
    from:"FROM station_price_reports r JOIN users u ON r.user_id=u.id",
    columns:`r.id,r.station_name AS "stationName",r.reference,r.fuel,r.price_cents AS "priceCents",
      r.municipality_id AS "municipalityId",r.updated_at AS "updatedAt",r.user_id AS "userId",u.username`,
    schema:[["fuel","r.fuel",fuels,"Combustível"]],
    dateColumn:"r.updated_at",
    map:r=>({...r,municipality:municipalityById(r.municipalityId)})
  })));
  app.delete("/api/admin/community/:id",writer,async(req,res)=>{
    const result=await db.prepare("DELETE FROM station_price_reports WHERE id=?").run(idOf(req));
    if (!result.changes) return res.status(404).json({error:"Publicação não encontrada."});
    res.json({ok:true});
  });
}
