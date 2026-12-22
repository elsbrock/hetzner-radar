-- Migration 0022: browser notifications (Web Push)
-- Additive: an engine from before it keeps working, and sends no pushes.

-- One per browser that asked for notifications. The endpoint is a secret address at the
-- browser's push service: whoever has it and our key can send there.
CREATE TABLE push_subscription (
    endpoint TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    -- The browser's keys, which its messages are encrypted for.
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    -- The sign-in that added it: signing out removes it. No reference, because a
    -- session that merely expires must not end the notifications.
    session_id TEXT,
    -- "Firefox on Linux"
    label TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- When its push service first said it no longer exists; cleared when it takes a message again.
    gone_at DATETIME
);
CREATE INDEX idx_push_subscription_user ON push_subscription(user_id);

ALTER TABLE price_alert ADD COLUMN push_notifications BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE price_alert_history ADD COLUMN push_notifications BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE cloud_availability_alert ADD COLUMN push_notifications BOOLEAN NOT NULL DEFAULT FALSE;

-- One per message sent to a user's browsers, to tell whether pushes are of use.
CREATE TABLE push_message (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('price', 'cloud')),
    sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- How many browsers' push services took it.
    accepted INTEGER NOT NULL DEFAULT 0,
    -- When it was first clicked.
    clicked_at DATETIME
);
CREATE INDEX idx_push_message_user ON push_message(user_id);
