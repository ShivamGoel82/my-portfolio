CREATE TABLE IF NOT EXISTS portfolio_enquiries (
  request_id uuid PRIMARY KEY,
  sender varchar(80) NOT NULL CHECK (length(trim(sender)) > 0),
  email varchar(160) NOT NULL,
  message varchar(1000) NOT NULL CHECK (length(trim(message)) > 0),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS enquiry_time ON portfolio_enquiries (received_at DESC);
CREATE INDEX IF NOT EXISTS enquiry_sender_time ON portfolio_enquiries (lower(email), received_at DESC);
