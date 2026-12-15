-- One household per deployment. Existing prices already carry their own currency.
CREATE TABLE family_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]')
) STRICT;

INSERT INTO family_settings (id, currency) VALUES (1, 'GBP');
