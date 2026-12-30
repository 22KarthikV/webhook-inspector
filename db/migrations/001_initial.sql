-- One row per webhook that passed the signature check.
CREATE TABLE events (
  -- The sender's event ID. The primary key is what stops duplicates.
  id          TEXT PRIMARY KEY,
  -- The exact bytes received. BYTEA, because a broken body can hold bytes TEXT refuses.
  raw_body    BYTEA NOT NULL,
  -- 'pending' means stored but not processed yet.
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'succeeded', 'failed')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row each time we tried to process an event.
CREATE TABLE attempts (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id     TEXT NOT NULL REFERENCES events (id),
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  result       TEXT NOT NULL CHECK (result IN ('succeeded', 'failed')),
  error_code   TEXT CHECK (error_code IN (
                 'invalid_json', 'crm_timeout', 'crm_server_error',
                 'crm_unauthorized', 'crm_missing_field', 'crm_unknown_error'
               )),
  -- A failure always has a code. A success never does.
  CHECK ((result = 'failed') = (error_code IS NOT NULL))
);

CREATE INDEX attempts_event_id ON attempts (event_id);

-- Webhooks refused with a 401. Time and reason only, never the payload.
CREATE TABLE rejections (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rejected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason      TEXT NOT NULL CHECK (reason IN (
                'bad_headers', 'timestamp_out_of_range', 'signature_mismatch'
              ))
);

-- The two tables below belong to the mock CRM. They stand in for another company's
-- system, so they have no foreign key to our tables.

-- The primary key makes the CRM store each event ID once.
CREATE TABLE mock_crm_bookings (
  idempotency_key TEXT PRIMARY KEY,
  -- JSON, not JSONB, because JSONB refuses some valid text such as \u0000.
  booking         JSON NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A single row that tells the mock CRM how to answer.
CREATE TABLE mock_crm_settings (
  only_row BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_row),
  mode     TEXT NOT NULL DEFAULT 'success' CHECK (mode IN (
             'success', 'timeout', 'server_error', 'unauthorized', 'missing_field'
           ))
);

INSERT INTO mock_crm_settings DEFAULT VALUES;
