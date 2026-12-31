BEGIN;
-- Existing Render installations already have this table and these indexes.
CREATE TABLE IF NOT EXISTS portfolio_enquiries (
  request_id uuid PRIMARY KEY,
  sender varchar(80) NOT NULL CHECK (length(trim(sender)) > 0),
  email varchar(160) NOT NULL,
  message varchar(1000) NOT NULL CHECK (length(trim(message)) > 0),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS enquiry_time ON portfolio_enquiries (received_at DESC);
CREATE INDEX IF NOT EXISTS enquiry_sender_time ON portfolio_enquiries (lower(email), received_at DESC);

-- Keep the message history. Only recent rows contribute to the rolling limits.
CREATE TABLE IF NOT EXISTS portfolio_access (
  token_hash text PRIMARY KEY,
  scope text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('challenge','session')),
  nonce text,
  subject text,
  expires_at timestamptz NOT NULL,
  CHECK ((kind='challenge' AND nonce IS NOT NULL AND subject IS NULL)
      OR (kind='session' AND nonce IS NULL AND subject IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS portfolio_access_expiry ON portfolio_access(expires_at);
REVOKE ALL ON portfolio_access FROM PUBLIC;
DO $grant$
BEGIN
  IF current_database()='portfolio_preview' AND EXISTS (SELECT FROM pg_roles WHERE rolname='portfolio_preview_api') THEN
    GRANT SELECT, INSERT ON portfolio_enquiries TO portfolio_preview_api;
    GRANT SELECT, INSERT, DELETE ON portfolio_access TO portfolio_preview_api;
  ELSIF current_database()='portfolio' AND EXISTS (SELECT FROM pg_roles WHERE rolname='portfolio_api') THEN
    GRANT SELECT, INSERT ON portfolio_enquiries TO portfolio_api;
    GRANT SELECT, INSERT, DELETE ON portfolio_access TO portfolio_api;
  END IF;
END $grant$;
COMMIT;
