import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { transaction } from "./database.js";
import { setupRecovery, clearRecoveryChallenges } from "./recovery.js";
import { readAccountState, readAccountOverview } from "./accountModeration.js";

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const sessionDuration = 14 * 24 * 60 * 60 * 1000;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("base64url");
const userPattern = /^[a-z0-9_.-]{3,32}$/;
const usernameOf = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
const validPassword = (value) =>
  typeof value === "string" &&
  value.length >= 12 &&
  value.length <= 128 &&
  Buffer.byteLength(value, "utf8") <= 512;
const invalidCredentials = "Usuário, senha ou código inválido.";
let activeHashes = 0;
async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  if (activeHashes >= 4) {
    const error = new Error("Servidor ocupado. Tente novamente.");
    error.status = 503;
    throw error;
  }
  activeHashes++;
  try {
    return `scrypt-v1:${salt}:${(await derive(password, Buffer.from(salt, "hex"), 64, options)).toString("hex")}`;
  } finally {
    activeHashes--;
  }
}
const dummyHash =
  "scrypt-v1:00000000000000000000000000000000:" + "0".repeat(128);
async function checkPassword(password, stored = dummyHash) {
  const [, salt, hash] = stored.split(":");
  const encoded = await hashPassword(password, salt);
  return timingSafeEqual(
    Buffer.from(encoded.split(":")[2], "hex"),
    Buffer.from(hash, "hex"),
  );
}

export function limiter({ windowMs, max, key }) {
  const buckets = new Map();
  let nextCleanup = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [k, v] of buckets) if (v.until <= now) buckets.delete(k);
      nextCleanup = now + 60000;
    }
    const id = key(req);
    let entry = buckets.get(id);
    if (!entry || entry.until <= now) {
      if (buckets.size >= 20000 && !entry)
        return res
          .status(429)
          .json({ error: "Muitas solicitações. Tente mais tarde." });
      entry = { count: 0, until: now + windowMs };
      buckets.set(id, entry);
    }
    if (++entry.count > max) {
      res.set("Retry-After", String(Math.ceil((entry.until - now) / 1000)));
      return res.status(429).json({
        error: "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
      });
    }
    next();
  };
}
export function setupAuth(app, db, { secure = false, env = {}, fetchImpl = fetch } = {}) {
  const cookieName = secure ? "__Host-abastece_session" : "abastece_session";
  const cookieOptions = {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
  };
  const userByName = db.prepare("SELECT * FROM users WHERE username=?");
  const findSession = db.prepare(
    "SELECT u.id,u.username,s.token_hash FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?",
  );
  const deleteSession = db.prepare("DELETE FROM sessions WHERE token_hash=?");
  const deleteSessions = db.prepare("DELETE FROM sessions WHERE user_id=?");
  const cleanExpired = db.prepare("DELETE FROM sessions WHERE expires_at<=?");
  function cookieHash(req) {
    const part = (req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName + "="));
    const raw = part?.slice(cookieName.length + 1);
    return typeof raw === "string" && /^[a-zA-Z0-9_-]{43}$/.test(raw)
      ? digest(raw)
      : null;
  }
  async function session(req) {
    const hash = cookieHash(req);
    return hash ? (await findSession.get(hash, Date.now()) ?? null) : null;
  }
  async function requireIdentity(req, res, next) {
    const row = await session(req);
    if (!row)
      return res
        .status(401)
        .json({ error: "Entre na sua conta para continuar." });
    req.user = { id: row.id, username: row.username };
    req.sessionHash = row.token_hash;
    return next();
  }
  async function requireUser(req,res,next){
    await requireIdentity(req,res,async()=>{
      try {
        const account=await readAccountState(db,req.user.id);
        if(account.restricted)return res.status(403).json({error:"O acesso a este recurso foi restringido. Consulte o estado da sua conta.",code:"ACCOUNT_RESTRICTED"});
        next();
      } catch(e){ next(e); }
    });
  }
  const publicUser = (u) => ({ id: u.id, username: u.username });
  async function issueSession(req, res, user) {
    const raw = randomToken();
    await transaction(db, async () => {
      if(user.password_hash && (await userByName.get(user.username))?.password_hash !== user.password_hash) {const error=new Error("Conta alterada. Entre novamente.");error.status=409;throw error;}
      await cleanExpired.run(Date.now());
      const old = cookieHash(req);
      if (old) await deleteSession.run(old);
      // Mantém no máximo 10 sessões ativas por conta.
      await db.prepare(
        "DELETE FROM sessions WHERE user_id=? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id=? ORDER BY expires_at DESC LIMIT 9)",
      ).run(user.id, user.id);
      await db.prepare(
        "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)",
      ).run(digest(raw), user.id, Date.now() + sessionDuration);
    },user.id);
    res.cookie(cookieName, raw, { ...cookieOptions, maxAge: sessionDuration });
  }
  function validateNew(req, res) {
    const username = usernameOf(req.body?.username),
      password = req.body?.password;
    if (!userPattern.test(username)) {
      res.status(400).json({
        error:
          "Use de 3 a 32 caracteres no usuário: letras, números, ponto, hífen ou sublinhado.",
      });
      return null;
    }
    if (!validPassword(password)) {
      res.status(400).json({
        error:
          "Crie uma senha de 12 a 128 caracteres.",
      });
      return null;
    }
    return { username, password };
  }
  const ipLimit = limiter({
    windowMs: 15 * 60000,
    max: 40,
    key: (req) => req.ip,
  });
  const nameLimit = limiter({
    windowMs: 15 * 60000,
    max: 12,
    key: (req) => usernameOf(req.body?.username).slice(0, 32) || req.ip,
  });
  const sensitiveLimit = limiter({
    windowMs: 15 * 60000,
    max: 10,
    key: (req) => req.user.id,
  });
  app.get("/api/auth/session", async (req, res) => {
    const u = await session(req);
    res.json({ user: u ? publicUser(u) : null });
  });
  app.get("/api/auth/account-status",requireIdentity,async(req,res)=>res.json(await readAccountOverview(db,req.user.id)));
  app.post("/api/auth/register", ipLimit, async (req, res) => {
    const input = validateNew(req, res);
    if (!input) return;
    if (await userByName.get(input.username))
      return res
        .status(409)
        .json({ error: "Esse usuário não está disponível. Escolha outro." });
    const passwordHash = await hashPassword(input.password),
      recoveryCode = randomToken(),
      id = randomUUID();
    try {
      await db.prepare(
        "INSERT INTO users(id,username,password_hash,recovery_hash,created_at) VALUES(?,?,?,?,?)",
      ).run(
        id,
        input.username,
        passwordHash,
        digest(recoveryCode),
        new Date().toISOString(),
      );
    } catch (error) {
      if (await userByName.get(input.username))
        return res
          .status(409)
          .json({ error: "Esse usuário não está disponível." });
      throw error;
    }
    const user = { id, username: input.username };
    await issueSession(req, res, user);
    res.status(201).json({ user, recoveryCode });
  });
  app.post("/api/auth/login", ipLimit, nameLimit, async (req, res) => {
    const username = usernameOf(req.body?.username),
      password = req.body?.password;
    if (
      !userPattern.test(username) ||
      typeof password !== "string" ||
      password.length > 128 ||
      Buffer.byteLength(password) > 512
    )
      return res.status(401).json({ error: invalidCredentials });
    const user = await userByName.get(username);
    const valid = await checkPassword(password, user?.password_hash);
    if (
      !valid ||
      !user ||
      (await userByName.get(username))?.password_hash !== user.password_hash
    )
      return res.status(401).json({ error: invalidCredentials });
    await issueSession(req, res, user);
    res.json({ user: publicUser(user) });
  });
  app.post("/api/auth/recover", ipLimit, nameLimit, async (req, res) => {
    const input = validateNew(req, res);
    if (!input) return;
    const user = await userByName.get(input.username),
      code = req.body?.recoveryCode;
    if (
      !user ||
      typeof code !== "string" ||
      !/^[a-zA-Z0-9_-]{43}$/.test(code) ||
      !timingSafeEqual(
        Buffer.from(digest(code), "hex"),
        Buffer.from(user.recovery_hash, "hex"),
      )
    )
      return res.status(401).json({ error: invalidCredentials });
    const password = await hashPassword(input.password),
      recoveryCode = randomToken();
    const changed = await transaction(db, async () => {
      const result = await db
        .prepare(
          "UPDATE users SET password_hash=?,recovery_hash=? WHERE id=? AND recovery_hash=?",
        )
        .run(password, digest(recoveryCode), user.id, user.recovery_hash);
      if (result.changes !== 1) return false;
      await deleteSessions.run(user.id);
      await clearRecoveryChallenges(db,user.id);
      return true;
    },user.id);
    if (!changed) return res.status(401).json({ error: invalidCredentials });
    await issueSession(req, res, {...user,password_hash:password});
    res.json({ user: publicUser(user), recoveryCode, accountStatus:await readAccountState(db,user.id) });
  });
  app.post("/api/auth/logout", async (req, res) => {
    const hash = cookieHash(req);
    if (hash) await deleteSession.run(hash);
    res.clearCookie(cookieName, cookieOptions);
    res.json({ ok: true });
  });
  async function verifyCurrent(req, res) {
    const value = req.body?.currentPassword;
    const row = await userByName.get(req.user.username);
    if (
      typeof value !== "string" ||
      value.length > 128 ||
      Buffer.byteLength(value) > 512 ||
      !row
    ) {
      res.status(401).json({ error: "Senha atual incorreta." });
      return null;
    }
    if (
      !(await checkPassword(value, row.password_hash)) ||
      !(await session(req)) ||
      (await userByName.get(req.user.username))?.password_hash !== row.password_hash
    ) {
      res
        .status(401)
        .json({ error: "Senha atual incorreta ou sessão encerrada." });
      return null;
    }
    return row;
  }
  app.post(
    "/api/auth/change-password",
    requireUser,
    sensitiveLimit,
    async (req, res) => {
      const value = req.body?.password;
      if (!validPassword(value))
        return res
          .status(400)
          .json({ error: "Crie uma senha de 12 a 128 caracteres." });
      const row = await verifyCurrent(req, res);
      if (!row) return;
      const password = await hashPassword(value);
      const changed = await transaction(db, async () => {
        if(!(await session(req)))return false;
        const result = await db
          .prepare(
            "UPDATE users SET password_hash=? WHERE id=? AND password_hash=?",
          )
          .run(password, row.id, row.password_hash);
        if (!result.changes) return false;
        await deleteSessions.run(row.id);
        await clearRecoveryChallenges(db,row.id);
        return true;
      },row.id);
      if (!changed)
        return res
          .status(409)
          .json({ error: "A conta foi alterada. Entre novamente." });
      await issueSession(req, res, {...row,password_hash:password});
      res.json({ ok: true });
    },
  );
  app.post(
    "/api/auth/recovery-code",
    requireUser,
    sensitiveLimit,
    async (req, res) => {
      const row = await verifyCurrent(req, res);
      if (!row) return;
      const recoveryCode = randomToken();
      const changed=await transaction(db,async()=>{
        if(!(await session(req)) || (await userByName.get(row.username))?.password_hash!==row.password_hash)return false;
        await db.prepare("UPDATE users SET recovery_hash=? WHERE id=?").run(digest(recoveryCode),row.id);return true;
      },row.id);
      if(!changed)return res.status(409).json({error:"Conta alterada. Entre novamente."});
      res.json({ recoveryCode });
    },
  );
  app.delete(
    "/api/auth/account",
    requireIdentity,
    sensitiveLimit,
    async (req, res) => {
      const row = await verifyCurrent(req, res);
      if (!row) return;
      const removed=await transaction(db,async()=>{
        if(!(await session(req)) || (await userByName.get(row.username))?.password_hash!==row.password_hash)return false;
        await db.prepare("DELETE FROM users WHERE id=?").run(row.id);return true;
      },row.id);
      if(!removed)return res.status(409).json({error:"Conta alterada. Entre novamente."});
      res.clearCookie(cookieName, cookieOptions);
      res.json({ ok: true });
    },
  );
  setupRecovery(app,db,{env,fetchImpl,requireUser,verifyCurrent,session,hashPassword,validPassword,digest,randomToken,limiter});
  return {requireUser,requireIdentity,verifyCurrent};
}
