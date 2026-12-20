CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE route_drafts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id TEXT UNIQUE NOT NULL,
  origin TEXT NOT NULL, destination TEXT NOT NULL,
  distance DOUBLE PRECISION NOT NULL CHECK(distance > 0 AND distance <= 20000),
  duration DOUBLE PRECISION NOT NULL CHECK(duration >= 0 AND duration <= 100000),
  path geometry(LineString,4326) NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX route_drafts_expiry ON route_drafts(expires_at);
CREATE TABLE trips (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL, destination TEXT NOT NULL,
  distance DOUBLE PRECISION NOT NULL CHECK(distance>0),
  duration DOUBLE PRECISION NOT NULL CHECK(duration>=0),
  round_trip BOOLEAN NOT NULL,
  vehicle TEXT CHECK(vehicle IS NULL OR vehicle::jsonb IS NOT NULL),
  fuel TEXT CHECK(fuel IS NULL OR fuel IN ('gasolina','diesel')),
  consumption DOUBLE PRECISION CHECK(consumption > 0 AND consumption <= 100),
  fuel_price DOUBLE PRECISION CHECK(fuel_price > 0 AND fuel_price <= 100),
  liters DOUBLE PRECISION CHECK(liters>0),
  cost DOUBLE PRECISION CHECK(cost>0),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX trips_user_date ON trips(user_id, updated_at DESC,id DESC);
CREATE TABLE route_station_searches (
  route_id TEXT PRIMARY KEY REFERENCES route_drafts(id) ON DELETE CASCADE,
  fetched_at BIGINT NOT NULL,
  results JSONB NOT NULL
);
