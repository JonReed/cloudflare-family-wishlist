ALTER TABLE items
ADD COLUMN visibility TEXT NOT NULL DEFAULT 'everyone'
CHECK (visibility IN ('everyone', 'except-recipient', 'only-creator'));
