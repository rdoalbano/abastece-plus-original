import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  openDatabase,
  readData,
  writePreferences,
  insertRecord,
  transaction,
} from "./database.js";
import { setupAuth, limiter } from "./auth.js";
import { listRecoveryContacts } from "./recovery.js";
import { readAccountOverview } from "./accountModeration.js";
import { setupAdmin } from "./admin.js";
import {
  cleanPreferences,
  cleanRecord,
  cleanVehicle,
  InputError,
} from "./validation.js";

import { catalog } from "./catalog.js";
import {
  listCommunityPrices,
  publishCommunityPrice,
  deleteCommunityPrice,
  exportCommunityPrices,
  rankCommunityPrices,
} from "./community.js";

import { saveRoute, setupTrips, exportTrips } from "./trips.js";
import { listFeedback, createFeedback, deleteFeedback } from "./feedback.js";

const APP_VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const MAX_RECORDS = 10000;
const isPoint = (p) =>
  p &&
  typeof p.latitude === "number" &&
  typeof p.longitude === "number" &&
  Number.isFinite(p.latitude) &&
  Number.isFinite(p.longitude) &&
  Math.abs(p.latitude) <= 90 &&
  Math.abs(p.longitude) <= 180;
const coords = (p) => [p.longitude, p.latitude];
const boundedText = (v, n) =>
  typeof v === "string" && v.trim() && v.length <= n;
const upstreamError = (res, code, message) =>
  res
    .status([400, 404, 429, 503].includes(code) ? code : 502)
    .json({ error: message });

export async function createApp({
  env = process.env,
  databaseUrl = env.DATABASE_URL,
  db: injectedDb,
  fetchImpl = fetch,
  distPath = resolve("dist"),
} = {}) {
  const secure = env.NODE_ENV === "production";
  let configuredOrigin = null;
  if (env.APP_ORIGIN) {
    const u = new URL(env.APP_ORIGIN);
    if (
      !["http:", "https:"].includes(u.protocol) ||
      u.origin !== env.APP_ORIGIN
    )
      throw new Error(
        "APP_ORIGIN deve ser uma origem, sem caminho ou barra final.",
      );
    configuredOrigin = u.origin;
  }
  if (secure && (!configuredOrigin || !configuredOrigin.startsWith("https://")))
    throw new Error("Em produção, configure APP_ORIGIN com HTTPS.");
  if (secure && !env.ORS_API_KEY) {
    console.warn(
      "Integrações externas incompletas: os recursos correspondentes terão modo manual ou aviso de indisponibilidade.",
    );
  }
  const app = express();
  app.disable("x-powered-by");
  // Somente quando houver um proxy confiável diretamente à frente do Express.
  if (env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  const db = injectedDb ?? (await openDatabase(databaseUrl));
  app.locals.db = db;
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.set(
      "Permissions-Policy",
      "geolocation=(self), camera=(), microphone=()",
    );
    if (secure) res.set("Strict-Transport-Security", "max-age=31536000");
    // O Leaflet usa estilos inline; scripts permanecem restritos aos arquivos locais.
    if (secure)
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org; connect-src 'self' https://combustivelapi.com.br; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      );
    next();
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (
      req.get("X-Abastece-Request") !== "1" ||
      req.get("Sec-Fetch-Site") === "cross-site"
    )
      return res
        .status(403)
        .json({ error: "Origem da solicitação não autorizada." });
    const origin = req.get("Origin");
    if (origin) {
      let allowed = origin === configuredOrigin;
      if (!secure) {
        try {
          const url = new URL(origin);
          allowed ||=
            ["http:", "https:"].includes(url.protocol) &&
            ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        } catch {
          /* rejeita */
        }
      }
      if (!allowed)
        return res
          .status(403)
          .json({ error: "Origem da solicitação não autorizada." });
    }
    if (req.method !== "DELETE" && !req.is("application/json"))
      return res.status(415).json({ error: "Envie os dados em JSON." });
    next();
  });
  app.use(
    "/api",
    limiter({ windowMs: 60000, max: 300, key: (req) => req.ip }),
    express.json({ limit: "2mb", strict: true }),
  );
  app.get("/api/health", async (_req, res) => {
    await db.prepare("SELECT 1").get();
    res.json({ status: "ok", version: APP_VERSION });
  });
  const { requireUser, requireIdentity, verifyCurrent } = setupAuth(app, db, {
    secure,
    env,
    fetchImpl,
  });
  app.get(
    "/api/data/export",
    requireIdentity,
    limiter({ windowMs: 60000, max: 20, key: (req) => req.user.id }),
    async (req, res) => {
      res.set(
        "Content-Disposition",
        'attachment; filename="abastece-meus-dados.json"',
      );
      res.json({
        version: 1,
        exportedAt: new Date().toISOString(),
        ...(await readData(db, req.user.id, { includeLegacy: true })),
        communityReports: await exportCommunityPrices(db, req.user.id),
        feedbackReports: await listFeedback(db, req.user.id),
        recoveryContacts: await listRecoveryContacts(db, req.user.id),
        accountStatus: await readAccountOverview(db, req.user.id),
        trips: await exportTrips(db, req.user.id),
      });
    },
  );
  app.use(
    "/api",
    requireUser,
    limiter({ windowMs: 60000, max: 180, key: (req) => req.user.id }),
  );
  setupAdmin(app, db, { verifyCurrent });
  app.get("/api/data", async (req, res) =>
    res.json(await readData(db, req.user.id)),
  );
  app.put("/api/preferences", async (req, res) => {
    const settings = cleanPreferences(req.body?.preferences);
    const expected = req.body?.revision;
    if (!Number.isInteger(expected) || expected < 0)
      throw new InputError("Versão de preferências inválida.");
    const revision = await transaction(
      db,
      async () => {
        const current =
          (
            await db
              .prepare("SELECT revision FROM user_preferences WHERE user_id=?")
              .get(req.user.id)
          )?.revision ?? 0;
        if (current !== expected) return null;
        await writePreferences(db, req.user.id, settings);
        return current + 1;
      },
      req.user.id,
    );
    if (revision === null)
      return res
        .status(409)
        .json({
          error:
            "Os dados foram alterados em outra sessão. Recarregue a conta antes de salvar.",
        });
    res.json({ ok: true, revision });
  });
  app.post("/api/fuel-records", async (req, res) => {
    const r = cleanRecord(req.body),
      userId = req.user.id;
    const outcome = await transaction(
      db,
      async () => {
        const existing = await db
          .prepare("SELECT id FROM fuel_records WHERE user_id=? AND id=?")
          .get(userId, r.id);
        if (existing) {
          const old = (await readData(db, userId)).history.find(
            (x) => x.id === r.id,
          );
          if (JSON.stringify(old) === JSON.stringify(r))
            return { status: 200, body: { record: old } };
          return {
            status: 409,
            body: {
              error: "Já existe um abastecimento com essa identificação.",
            },
          };
        }
        if (
          (
            await db
              .prepare("SELECT count(*) AS n FROM fuel_records WHERE user_id=?")
              .get(userId)
          ).n >= MAX_RECORDS
        )
          return {
            status: 409,
            body: {
              error:
                "Limite de registros atingido. Exporte o histórico antes de remover registros antigos.",
            },
          };
        await insertRecord(db, userId, r);
        return { status: 201, body: { record: r } };
      },
      userId,
    );
    res.status(outcome.status).json(outcome.body);
  });
  app.delete("/api/fuel-records/:id", async (req, res) => {
    const result = await db
      .prepare("DELETE FROM fuel_records WHERE user_id=? AND id=?")
      .run(req.user.id, req.params.id);
    if (!result.changes)
      return res.status(404).json({ error: "Abastecimento não encontrado." });
    res.json({ ok: true });
  });
  app.post("/api/data/import", async (req, res) => {
    const { preferences, history } = req.body || {};
    if (
      !Array.isArray(history) ||
      history.length > MAX_RECORDS ||
      (!preferences && !history.length)
    )
      throw new InputError("Não há dados válidos para importar.");
    const settings = preferences == null ? null : cleanPreferences(preferences);
    const records = history.map((record) =>
      cleanRecord(record, { legacy: true }),
    );
    if (new Set(records.map((r) => r.id)).size !== records.length)
      throw new InputError("A importação contém registros duplicados.");
    const id = req.user.id;
    const didImport = await transaction(
      db,
      async () => {
        const existing = await readData(db, id, { includeLegacy: true });
        if (existing.preferences || existing.history.length) return false;
        // Mesmo se o legado só tiver histórico, registra a importação.
        await writePreferences(db, id, settings || cleanPreferences({}));
        for (const record of records) await insertRecord(db, id, record);
        return true;
      },
      id,
    );
    if (!didImport)
      return res
        .status(409)
        .json({
          error:
            "A conta já contém dados. A importação não sobrescreve informações.",
        });
    res.json(await readData(db, id));
  });

  // Feedback privado: os usuários veem somente os próprios reports.
  // O operador autorizado consulta todas as contribuições via /api/admin ou script local.
  const feedbackWriter = limiter({
    windowMs: 60 * 60 * 1000,
    max: 20,
    key: (req) => req.user.id,
  });
  app.get("/api/reports", async (req, res) =>
    res.json({ reports: await listFeedback(db, req.user.id) }),
  );
  app.post("/api/reports", feedbackWriter, async (req, res) => {
    const result = await transaction(
      db,
      () => createFeedback(db, req.user.id, req.body),
      req.user.id,
    );
    res.status(result.created ? 201 : 200).json(result);
  });
  app.delete("/api/reports/:id", feedbackWriter, async (req, res) => {
    if (!(await deleteFeedback(db, req.user.id, req.params.id)))
      return res.status(404).json({ error: "Report não encontrado." });
    res.json({ ok: true });
  });

  // Feed compartilhado entre contas, somente dentro do município selecionado.
  // Limite adicional nas mutações, sem consumir a cota das integrações externas.
  const communityWriter = limiter({
    windowMs: 60 * 60 * 1000,
    max: 40,
    key: (req) => req.user.id,
  });
  app.get("/api/community/ranking", async (req, res) =>
    res.json(await rankCommunityPrices(db, req.user.id, req.query)),
  );
  app.get("/api/community/prices", async (req, res) =>
    res.json(await listCommunityPrices(db, req.user.id, req.query)),
  );
  app.post("/api/community/prices", communityWriter, async (req, res) => {
    const result = await transaction(
      db,
      () => publishCommunityPrice(db, req.user.id, req.body),
      req.user.id,
    );
    res.status(result.updated ? 200 : 201).json(result);
  });
  app.delete("/api/community/prices/:id", communityWriter, async (req, res) => {
    if (
      !/^[a-f0-9-]{36}$/i.test(req.params.id) ||
      !(await deleteCommunityPrice(db, req.user.id, req.params.id))
    ) {
      return res.status(404).json({ error: "Publicação não encontrada." });
    }
    res.json({ ok: true });
  });

  const readUpstream = async (url, init = {}) =>
    fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
  const externalLimiter = limiter({
    windowMs: 60000,
    max: 70,
    key: (req) => req.user.id,
  });
  app.get("/api/catalog/brands", (_req, res) => res.json(catalog.brands()));
  app.get("/api/catalog/models", (req, res) => {
    if (!boundedText(req.query.brand, 150))
      throw new InputError("Marca inválida.");
    res.json(catalog.models(req.query.brand));
  });
  app.get("/api/catalog/periods", (req, res) => {
    if (
      !boundedText(req.query.brand, 150) ||
      !boundedText(req.query.model, 150)
    )
      throw new InputError("Marca ou modelo inválido.");
    res.json(catalog.periods(req.query.brand, req.query.model));
  });
  app.get("/api/catalog/versions", (req, res) => {
    const { brand, model, period } = req.query;
    if (
      !boundedText(brand, 150) ||
      !boundedText(model, 150) ||
      typeof period !== "string" ||
      !/^[ap]:[0-9]{4}$/.test(period)
    )
      throw new InputError("Filtros inválidos.");
    res.json(catalog.versions(brand, model, period));
  });
  app.get("/api/catalog/vehicles/:id", (req, res) => {
    const vehicle = catalog.get(req.params.id);
    if (!vehicle)
      return res.status(404).json({ error: "Veículo não encontrado." });
    res.json(vehicle);
  });
  app.post("/api/catalog/match", (req, res) =>
    res.json(catalog.match(cleanVehicle(req.body?.vehicle))),
  );
  setupTrips(app, db, { fetchImpl, env });
  const orsHeaders = { Authorization: env.ORS_API_KEY };
  const orsMissing = (res) =>
    res.status(503).json({ error: "Serviço de rotas não configurado." });
  app.get("/api/geocode", externalLimiter, async (req, res) => {
    if (!boundedText(req.query.text, 250))
      return res.status(400).json({ error: "Informe um endereço." });
    if (!env.ORS_API_KEY) return orsMissing(res);
    const params = new URLSearchParams({
      text: req.query.text.trim(),
      "boundary.country": "BRA",
      size: "5",
    });
    try {
      const r = await readUpstream(
        `https://api.heigit.org/pelias/v1/search?${params}`,
        { headers: orsHeaders },
      );
      if (!r.ok)
        return upstreamError(
          res,
          r.status,
          "Não foi possível consultar o endereço.",
        );
      const d = await r.json();
      if (!Array.isArray(d.features)) throw new Error();
      res.json(
        d.features
          .slice(0, 5)
          .map((f) => ({
            label: f.properties?.label,
            longitude: f.geometry?.coordinates?.[0],
            latitude: f.geometry?.coordinates?.[1],
          }))
          .filter((p) => typeof p.label === "string" && isPoint(p)),
      );
    } catch {
      res
        .status(502)
        .json({ error: "Geocodificação temporariamente indisponível." });
    }
  });
  app.get("/api/reverse-geocode", externalLimiter, async (req, res) => {
    const { latitude, longitude } = req.query;
    const point = { latitude: Number(latitude), longitude: Number(longitude) };
    if (
      !boundedText(latitude, 30) ||
      !boundedText(longitude, 30) ||
      !isPoint(point)
    )
      return res.status(400).json({ error: "Coordenadas inválidas." });
    if (!env.ORS_API_KEY) return orsMissing(res);
    const params = new URLSearchParams({
      "point.lat": latitude,
      "point.lon": longitude,
      size: "1",
    });
    try {
      const r = await readUpstream(
        `https://api.heigit.org/pelias/v1/reverse?${params}`,
        { headers: orsHeaders },
      );
      if (!r.ok)
        return upstreamError(
          res,
          r.status,
          "Não foi possível localizar o endereço.",
        );
      const d = await r.json();
      const props = d.features?.[0]?.properties;
      res.json({
        label: props?.label || "Minha localização atual",
        locality: props?.localadmin || props?.locality || null,
        region: props?.region_a || props?.region || null,
        ...point,
      });
    } catch {
      res
        .status(502)
        .json({ error: "Localização temporariamente indisponível." });
    }
  });
  app.post("/api/route", externalLimiter, async (req, res) => {
    const { origin, destination } = req.body || {};
    if (!isPoint(origin) || !isPoint(destination))
      return res
        .status(400)
        .json({ error: "Informe uma origem e um destino válidos." });
    if (!env.ORS_API_KEY) return orsMissing(res);
    try {
      const r = await readUpstream(
        "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson",
        {
          method: "POST",
          headers: { ...orsHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({
            coordinates: [coords(origin), coords(destination)],
            instructions: false,
            radiuses: [1000, 1000],
          }),
        },
      );
      if (!r.ok) {
        console.error("ORS Status:", r.status);
        console.error("ORS Resposta:", await r.text());

        return upstreamError(
          res,
          r.status,
          "Não foi possível calcular a rota.",
        );
      }
      const route = (await r.json()).features?.[0];
      if (!route)
        return res.status(404).json({ error: "Nenhuma rota encontrada." });
      const summary = route.properties?.summary,
        c = route.geometry?.coordinates;
      if (
        !Number.isFinite(summary?.distance) ||
        !Number.isFinite(summary?.duration) ||
        summary.distance <= 0 ||
        summary.distance > 20000000 ||
        summary.duration < 0 ||
        summary.duration > 6000000 ||
        !Array.isArray(c) ||
        c.length < 2 ||
        c.length > 200000 ||
        !c.every(
          (p) =>
            Array.isArray(p) && isPoint({ longitude: p[0], latitude: p[1] }),
        )
      )
        throw new Error();
      const routeId = await saveRoute(db, req.user.id, {
        origin,
        destination,
        distance: summary.distance / 1000,
        duration: summary.duration / 60,
        coordinates: c,
      });
      res.json({
        routeId,
        distance: summary.distance / 1000,
        duration: summary.duration / 60,
        coordinates: c,
      });
    } catch {
      res
        .status(502)
        .json({ error: "Serviço de rotas temporariamente indisponível." });
    }
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Rota não encontrada." }),
  );
  if (existsSync(resolve(distPath, "index.html"))) {
    app.use(express.static(distPath, { index: false }));
    app.get("/{*path}", (_req, res) =>
      res.sendFile(resolve(distPath, "index.html"), {
        headers: { "Cache-Control": "no-cache" },
      }),
    );
  } else
    app.get("/", (_req, res) =>
      res
        .type("text")
        .send("Abastece+ API. Execute npm run dev ou npm run build."),
    );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof InputError)
      return res.status(400).json({ error: error.message });
    if (error.type === "entity.too.large")
      return res
        .status(413)
        .json({ error: "Dados acima do limite permitido." });
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ error: "JSON inválido." });
    if ([404, 409, 503].includes(error.status))
      return res.status(error.status).json({ error: error.message });
    console.error("Erro interno:", error.code || error.name); // Não registra senhas, tokens, localização nem payload.
    res
      .status(500)
      .json({ error: "Ocorreu um erro no servidor. Tente novamente." });
  });
  return { app, db };
}
