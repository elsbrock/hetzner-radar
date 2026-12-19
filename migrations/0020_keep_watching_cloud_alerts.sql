-- Migration 0020: cloud alerts that keep watching after they fire
-- Additive: an engine from before it keeps working.

-- Until when the alert stays armed after firing. NULL, or a time in the past: it fires once and pauses.
ALTER TABLE cloud_availability_alert ADD COLUMN keep_until DATETIME;

-- When it last sent an email since it was set up: one that keeps watching waits before the next.
ALTER TABLE cloud_availability_alert ADD COLUMN emailed_at DATETIME;

-- What came back into stock during that wait, as a JSON array of "<server type id>:<location id>".
-- Still in stock when the wait is over, it is announced then. Read every minute, hence the index.
ALTER TABLE cloud_availability_alert ADD COLUMN missed TEXT;
CREATE INDEX idx_cloud_alert_missed ON cloud_availability_alert(id) WHERE missed IS NOT NULL;
