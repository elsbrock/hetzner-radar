-- Migration 0021: links in alert emails to keep an alert watching or stop it, without signing in
-- Additive: an engine from before it keeps working, and sends emails without the link.

-- One per alert email. The token is the link: whoever holds it may change these alerts.
CREATE TABLE alert_email_link (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    -- A price alert email: the firing it announced.
    price_firing_id INTEGER REFERENCES price_alert_history(id) ON DELETE CASCADE,
    -- A cloud alert email: the alerts it was about, as a JSON array of ids.
    cloud_alert_ids TEXT,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_alert_email_link_user ON alert_email_link(user_id);

-- What its owner did with each alert of the email; the latest answer counts.
-- `alert_id` is the price alert of the firing, or the cloud alert.
CREATE TABLE alert_email_answer (
    token TEXT NOT NULL REFERENCES alert_email_link(token) ON DELETE CASCADE,
    alert_id TEXT NOT NULL,
    answer TEXT NOT NULL CHECK (answer IN ('keep', 'got_one', 'not_looking')),
    answered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (token, alert_id)
);
