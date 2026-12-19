-- Migration 0019: price alerts that keep watching after they fire (#303)
-- Additive: an engine from before it keeps working.

-- Until when the alert stays after firing. NULL, or a time in the past: it fires once and closes.
ALTER TABLE price_alert ADD COLUMN keep_until DATETIME;

-- One alert can now fire many times, so a history row has its own id and names its alert.
-- Until now a row took the id of the alert, which fired once.
ALTER TABLE price_alert_history ADD COLUMN alert_id INTEGER;
UPDATE price_alert_history SET alert_id = id;
CREATE INDEX idx_price_alert_history_alert ON price_alert_history(alert_id);
CREATE INDEX idx_price_alert_history_user ON price_alert_history(user_id);

-- The rest of the alert's price view, to set up the same alert again. NULL: not recorded.
ALTER TABLE price_alert_history ADD COLUMN includes_ipv4_cost BOOLEAN;

-- Whether this firing went out by email; counted for the daily limit.
ALTER TABLE price_alert_history ADD COLUMN emailed BOOLEAN NOT NULL DEFAULT FALSE;
