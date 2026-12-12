ALTER TABLE categories ADD COLUMN kind_from_user INTEGER NOT NULL DEFAULT 0;

INSERT OR IGNORE INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
VALUES ('manual:security-deposit', 'Security deposit', 'Transfers', 'transfer', NULL, 0, '', 0);
