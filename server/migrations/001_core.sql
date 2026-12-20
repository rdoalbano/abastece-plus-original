
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
        recovery_hash TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        settings TEXT NOT NULL CHECK(settings::jsonb IS NOT NULL), updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS fuel_records (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL,
        date TEXT NOT NULL, created_at TEXT NOT NULL, vehicle TEXT CHECK(vehicle IS NULL OR vehicle::jsonb IS NOT NULL),
        fuel TEXT NOT NULL CHECK(fuel IN ('gasolina','etanol','diesel')),
        amount DOUBLE PRECISION NOT NULL CHECK(amount>0), price_per_liter DOUBLE PRECISION NOT NULL CHECK(price_per_liter>0),
        liters DOUBLE PRECISION NOT NULL CHECK(liters>0), odometer INTEGER CHECK(odometer>=0),
        full_tank INTEGER NOT NULL CHECK(full_tank IN (0,1)),
        PRIMARY KEY(user_id,id)
      );
      CREATE INDEX IF NOT EXISTS fuel_records_user_date ON fuel_records(user_id,date DESC,created_at DESC);
      CREATE TABLE IF NOT EXISTS station_price_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        municipality_id INTEGER NOT NULL,
        fuel TEXT NOT NULL DEFAULT 'gasolina' CHECK(fuel IN ('gasolina','diesel')),
        station_name TEXT NOT NULL CHECK(length(station_name) BETWEEN 2 AND 100),
        station_key TEXT NOT NULL,
        reference TEXT NOT NULL CHECK(length(reference)<=100),
        reference_key TEXT NOT NULL,
        price_cents INTEGER NOT NULL CHECK(price_cents BETWEEN 100 AND 3000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id,municipality_id,fuel,station_key,reference_key)
      );
      CREATE INDEX IF NOT EXISTS station_reports_municipality_recent ON station_price_reports(municipality_id,fuel,updated_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS station_reports_municipality_price ON station_price_reports(municipality_id,fuel,price_cents,updated_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS station_reports_user ON station_price_reports(user_id);
      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('bug','suggestion')),
        title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 120),
        description TEXT NOT NULL CHECK(length(description) BETWEEN 10 AND 2000),
        created_at TEXT NOT NULL,
        UNIQUE(user_id,request_id)
      );
      CREATE INDEX IF NOT EXISTS feedback_reports_user_date ON feedback_reports(user_id,created_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS feedback_reports_date ON feedback_reports(created_at DESC,id DESC);
    
