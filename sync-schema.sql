CREATE SCHEMA IF NOT EXISTS dingtou;

CREATE TABLE IF NOT EXISTS dingtou.sync_records (
  user_id text PRIMARY KEY,
  revision integer NOT NULL CHECK (revision > 0),
  snapshot jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(snapshot) = 'object' AND NOT (snapshot ? 'avatar'))
);

CREATE OR REPLACE VIEW dingtou.daily_summary AS
SELECT entry.key AS day, count(*) AS checkins
FROM dingtou.sync_records
CROSS JOIN LATERAL jsonb_each(snapshot->'days') AS entry
WHERE entry.value->'core' = 'true'::jsonb
GROUP BY entry.key;
