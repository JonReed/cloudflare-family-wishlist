-- Older Workers join only on wishlist_id. Keep restricted wishes out of that join
-- even during a rollback. Existing wishes and legacy inserts retain their audience
-- and do not start disclosing who added them.
ALTER TABLE family_settings ADD COLUMN visibility_editors TEXT NOT NULL DEFAULT 'creator'
  CHECK (visibility_editors IN ('creator', 'family'));
ALTER TABLE family_settings ADD COLUMN show_new_creators INTEGER NOT NULL DEFAULT 1
  CHECK (show_new_creators IN (0, 1));

CREATE TABLE items_with_visibility (
  id TEXT PRIMARY KEY NOT NULL,
  wishlist_id TEXT,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 2000),
  product_url TEXT CHECK (product_url IS NULL OR length(product_url) <= 2048),
  price_amount_minor INTEGER CHECK (
    price_amount_minor IS NULL OR price_amount_minor >= 0
  ),
  price_currency TEXT CHECK (
    price_currency IS NULL OR (
      length(price_currency) = 3 AND price_currency = upper(price_currency)
    )
  ),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (
    priority IN ('low', 'normal', 'high')
  ),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_by_member_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  image_url TEXT CHECK (image_url IS NULL OR length(image_url) <= 2048),
  visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (visibility IN ('everyone', 'except-recipient', 'only-creator')),
  restricted_wishlist_id TEXT,
  show_creator INTEGER NOT NULL DEFAULT 0 CHECK (show_creator IN (0, 1)),
  CHECK ((visibility = 'everyone' AND wishlist_id IS NOT NULL AND restricted_wishlist_id IS NULL)
      OR (visibility <> 'everyone' AND wishlist_id IS NULL AND restricted_wishlist_id IS NOT NULL)),
  FOREIGN KEY (restricted_wishlist_id) REFERENCES wishlists(id) ON DELETE CASCADE,
  FOREIGN KEY (wishlist_id) REFERENCES wishlists(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_member_id) REFERENCES members(id) ON DELETE RESTRICT
) STRICT;

INSERT INTO items_with_visibility (
  id, wishlist_id, title, notes, product_url, price_amount_minor, price_currency,
  priority, position, created_by_member_id, created_at, updated_at, image_url
)
SELECT id, wishlist_id, title, notes, product_url, price_amount_minor, price_currency,
       priority, position, created_by_member_id, created_at, updated_at, image_url
FROM items;

-- Copy the child table before replacing its parent. D1 enforces cascading deletes.
CREATE TABLE claims_with_visibility (
  item_id TEXT PRIMARY KEY NOT NULL,
  claimed_by_member_id TEXT,
  guest_token_hash TEXT,
  state TEXT NOT NULL DEFAULT 'claimed' CHECK (state IN ('claimed', 'purchased')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  share_link_name TEXT,
  CHECK ((claimed_by_member_id IS NOT NULL AND guest_token_hash IS NULL)
      OR (claimed_by_member_id IS NULL AND guest_token_hash IS NOT NULL AND length(guest_token_hash) = 64)),
  FOREIGN KEY (item_id) REFERENCES items_with_visibility(id) ON DELETE CASCADE,
  FOREIGN KEY (claimed_by_member_id) REFERENCES members(id) ON DELETE RESTRICT
) STRICT;

INSERT INTO claims_with_visibility (
  item_id, claimed_by_member_id, guest_token_hash, state, created_at, updated_at, share_link_name
)
SELECT item_id, claimed_by_member_id, guest_token_hash, state, created_at, updated_at, share_link_name
FROM claims;

DROP TABLE claims;
DROP TABLE items;
ALTER TABLE items_with_visibility RENAME TO items;
ALTER TABLE claims_with_visibility RENAME TO claims;

CREATE INDEX claims_member_idx ON claims (claimed_by_member_id);
CREATE INDEX claims_guest_idx ON claims (guest_token_hash);
CREATE INDEX items_wishlist_position_idx ON items (wishlist_id, position, created_at);
CREATE INDEX items_family_wishlist_idx ON items (COALESCE(wishlist_id, restricted_wishlist_id));
CREATE INDEX items_wishlist_priority_created_idx
  ON items (
    wishlist_id,
    (
      CASE priority
        WHEN 'high' THEN 0
        WHEN 'normal' THEN 1
        ELSE 2
      END
    ),
    created_at DESC,
    id DESC
  );

PRAGMA optimize;
