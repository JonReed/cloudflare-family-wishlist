import { normaliseProductImageUrl, normaliseProductUrl } from '../product-url';
import {
  isWishVisibility,
  visibilityNotice,
  WISH_NO_LONGER_VISIBLE,
  type WishVisibility
} from '../wish-visibility';

export const ITEM_PRIORITIES = ['low', 'normal', 'high'] as const;
export const CLAIM_STATES = ['claimed', 'purchased'] as const;

export type ItemPriority = (typeof ITEM_PRIORITIES)[number];
export type ClaimState = (typeof CLAIM_STATES)[number];

type ClaimDetails = {
  state: ClaimState;
  guestReservedAt?: string;
  claimedByMemberId: string | null;
  claimedByDisplayName: string;
  isClaimedByViewer: boolean;
};

type WishlistItemBase = {
  id: string;
  title: string;
  notes: string | null;
  productUrl: string | null;
  imageUrl: string | null;
  priceAmountMinor: number | null;
  priceCurrency: string | null;
  priority: ItemPriority;
  position: number;
  visibility: WishVisibility;
  addedBy?: { displayName: string; isViewer: boolean; isWishlistOwner: boolean };
};

export type WishlistItem = WishlistItemBase &
  ({ claimVisibility: 'hidden' } | { claimVisibility: 'visible'; claim: ClaimDetails | null });

export type FamilyWishlist = {
  id: string;
  owner: {
    id: string;
    displayName: string;
  };
  isOwn: boolean;
  items: WishlistItem[];
};

export type ItemInput = {
  title: FormDataEntryValue | null;
  notes: FormDataEntryValue | null;
  productUrl: FormDataEntryValue | null;
  imageUrl: FormDataEntryValue | null;
  price: FormDataEntryValue | null;
  priority: FormDataEntryValue | null;
  visibility?: FormDataEntryValue | null;
  previousVisibility?: FormDataEntryValue | null;
  confirmReveal?: FormDataEntryValue | null;
  confirmRestriction?: FormDataEntryValue | null;
};

type WishlistRow = {
  wishlist_id: string;
  owner_member_id: string;
  owner_display_name: string;
  item_id: string | null;
  item_title: string | null;
  item_notes: string | null;
  item_product_url: string | null;
  item_image_url: string | null;
  item_price_amount_minor: number | null;
  item_price_currency: string | null;
  item_priority: ItemPriority | null;
  item_position: number | null;
  item_visibility: WishVisibility | null;
  creator_id: string | null;
  creator_display_name: string | null;
  claim_state: ClaimState | null;
  guest_reserved_at: string | null;
  claimed_by_member_id: string | null;
  claimed_by_display_name: string | null;
};

type NormalisedItemInput = {
  title: string;
  notes: string | null;
  productUrl: string | null;
  imageUrl: string | null;
  priceAmountMinor: number | null;
  priceCurrency: 'GBP' | null;
  priority: ItemPriority;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// All callers join items and wishlists, and bind the viewer independently of the item.
function visibleWish(viewer: `?${number}`): string {
  return `(items.visibility = 'everyone'
    OR (items.visibility = 'except-recipient' AND wishlists.owner_member_id <> ${viewer})
    OR (items.visibility = 'only-creator' AND items.created_by_member_id = ${viewer}))`;
}

const LIST_FAMILY_WISHLISTS = `
  SELECT
    wishlists.id AS wishlist_id,
    members.id AS owner_member_id,
    members.display_name AS owner_display_name,
    items.id AS item_id,
    items.title AS item_title,
    items.notes AS item_notes,
    items.product_url AS item_product_url,
    items.image_url AS item_image_url,
    items.price_amount_minor AS item_price_amount_minor,
    items.price_currency AS item_price_currency,
    items.priority AS item_priority,
    items.position AS item_position,
    items.visibility AS item_visibility,
    creators.id AS creator_id,
    creators.display_name AS creator_display_name,
    claims.state AS claim_state,
    CASE WHEN claims.guest_token_hash IS NOT NULL THEN claims.created_at END AS guest_reserved_at,
    claims.claimed_by_member_id,
    COALESCE(claimants.display_name, claims.share_link_name) AS claimed_by_display_name
  FROM wishlists
  INNER JOIN members ON members.id = wishlists.owner_member_id
  LEFT JOIN items ON items.wishlist_id = wishlists.id AND ${visibleWish('?1')}
  LEFT JOIN members AS creators ON creators.id = items.created_by_member_id
  LEFT JOIN claims
    ON claims.item_id = items.id
    AND wishlists.owner_member_id <> ?1
  LEFT JOIN members AS claimants ON claimants.id = claims.claimed_by_member_id
  WHERE members.disabled_at IS NULL
    AND EXISTS (SELECT 1 FROM members AS viewers WHERE viewers.id = ?1 AND viewers.disabled_at IS NULL)
  ORDER BY
    CASE WHEN wishlists.owner_member_id = ?1 THEN 0 ELSE 1 END,
    members.display_name COLLATE NOCASE,
    CASE items.priority
      WHEN 'high' THEN 0
      WHEN 'normal' THEN 1
      ELSE 2
    END,
    items.created_at DESC,
    items.id DESC
`;

export class WishlistInputError extends Error {}

export class WishNoLongerVisibleError extends WishlistInputError {
  constructor() {
    super(WISH_NO_LONGER_VISIBLE);
  }
}

function readVisibility(value: unknown): WishVisibility | null {
  if (value == null) return null;
  if (isWishVisibility(value)) return value;
  throw new WishlistInputError('Choose who can see this wish from the options shown.');
}

function requireVisibilityConfirmation(
  input: ItemInput,
  visibility: WishVisibility,
  previous?: WishVisibility
) {
  const notice = visibilityNotice(previous, visibility);
  if (notice === 'reveal' && input.confirmReveal !== 'yes') {
    throw new WishlistInputError('Tick the box to confirm who can see this wish before saving.');
  }
  if (notice === 'restrict' && input.confirmRestriction !== 'yes') {
    throw new WishlistInputError('Tick the box to confirm the change in visibility before saving.');
  }
}

function requireUuid(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new WishlistInputError(`${label} is invalid.`);
  }

  return value;
}

function requireString(value: FormDataEntryValue | null, label: string): string {
  if (typeof value !== 'string') {
    throw new WishlistInputError(`${label} is required.`);
  }

  return value;
}

function normaliseItemInput(input: ItemInput): NormalisedItemInput {
  const title = requireString(input.title, 'A name for the wish').trim();
  if (title.length < 1 || title.length > 160) {
    throw new WishlistInputError('Give the wish a name between 1 and 160 characters.');
  }

  const notesValue = requireString(input.notes, 'Notes').trim();
  if (notesValue.length > 2000) {
    throw new WishlistInputError('Keep the extra details to 2,000 characters or fewer.');
  }

  const productUrlValue = requireString(input.productUrl, 'A link').trim();
  const productUrl = normaliseProductUrl(productUrlValue);
  if (productUrlValue && !productUrl) {
    throw new WishlistInputError(
      'That link doesn’t look right. Use an address beginning with http:// or https://.'
    );
  }

  const imageUrlValue = requireString(input.imageUrl, 'A picture link').trim();
  const imageUrl = normaliseProductImageUrl(imageUrlValue);
  if (imageUrlValue && !imageUrl) {
    throw new WishlistInputError(
      'That picture link doesn’t look right. Use a public address beginning with https://.'
    );
  }

  const priceValue = requireString(input.price, 'The price').trim();
  let priceAmountMinor: number | null = null;
  if (priceValue) {
    const match = /^(0|[1-9]\d{0,6})(?:\.(\d{1,2}))?$/.exec(priceValue);
    if (!match) {
      throw new WishlistInputError('Enter a price in pounds and pence, such as 24.50.');
    }

    const [, pounds, pence = ''] = match;
    priceAmountMinor = Number(pounds) * 100 + Number(pence.padEnd(2, '0'));
  }

  const priority = requireString(input.priority, 'A choice');
  if (!ITEM_PRIORITIES.includes(priority as ItemPriority)) {
    throw new WishlistInputError('Choose how much they’d like it from the options shown.');
  }

  return {
    title,
    notes: notesValue || null,
    productUrl,
    imageUrl,
    priceAmountMinor,
    priceCurrency: priceAmountMinor === null ? null : 'GBP',
    priority: priority as ItemPriority
  };
}

function requireChanged(result: D1Result, message: string): void {
  if (!result.success || result.meta.changes !== 1) {
    throw new WishlistInputError(message);
  }
}

async function requireReservationChanged(
  db: D1Database,
  result: D1Result,
  actorId: string,
  itemId: string,
  message: string
): Promise<void> {
  if (result.success && result.meta.changes === 1) return;

  const visible = await db
    .prepare(
      `SELECT items.id FROM items
       JOIN wishlists ON wishlists.id = items.wishlist_id
       JOIN members AS owners ON owners.id = wishlists.owner_member_id
       WHERE items.id = ?2 AND owners.disabled_at IS NULL AND ${visibleWish('?1')}
         AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND disabled_at IS NULL)`
    )
    .bind(actorId, itemId)
    .first();
  if (!visible) throw new WishNoLongerVisibleError();
  throw new WishlistInputError(message);
}

export async function listFamilyWishlists(
  db: D1Database,
  viewerMemberId: string
): Promise<FamilyWishlist[]> {
  const viewerId = requireUuid(viewerMemberId, 'The signed-in member');
  const { results } = await db.prepare(LIST_FAMILY_WISHLISTS).bind(viewerId).all<WishlistRow>();

  const wishlists = new Map<string, FamilyWishlist>();

  for (const row of results) {
    const isOwn = row.owner_member_id === viewerId;
    let wishlist = wishlists.get(row.wishlist_id);

    if (!wishlist) {
      wishlist = {
        id: row.wishlist_id,
        owner: {
          id: row.owner_member_id,
          displayName: row.owner_display_name
        },
        isOwn,
        items: []
      };
      wishlists.set(row.wishlist_id, wishlist);
    }

    if (
      !row.item_id ||
      !row.item_title ||
      !row.item_priority ||
      row.item_position === null ||
      !row.item_visibility
    ) {
      continue;
    }

    const item: WishlistItemBase = {
      id: row.item_id,
      title: row.item_title,
      notes: row.item_notes,
      productUrl: row.item_product_url,
      imageUrl: normaliseProductImageUrl(row.item_image_url),
      priceAmountMinor: row.item_price_amount_minor,
      priceCurrency: row.item_price_currency,
      priority: row.item_priority,
      position: row.item_position,
      visibility: row.item_visibility,
      ...(row.creator_id && row.creator_display_name !== null
        ? {
            addedBy: {
              displayName: row.creator_display_name,
              isViewer: row.creator_id === viewerId,
              isWishlistOwner: row.creator_id === row.owner_member_id
            }
          }
        : {})
    };

    if (isOwn) {
      wishlist.items.push({ ...item, claimVisibility: 'hidden' });
      continue;
    }

    const claim = row.claim_state
      ? {
          state: row.claim_state,
          ...(row.guest_reserved_at ? { guestReservedAt: row.guest_reserved_at } : {}),
          claimedByMemberId: row.claimed_by_member_id,
          claimedByDisplayName: row.claimed_by_display_name ?? 'A guest',
          isClaimedByViewer: row.claimed_by_member_id === viewerId
        }
      : null;

    wishlist.items.push({ ...item, claimVisibility: 'visible', claim });
  }

  return [...wishlists.values()];
}

export async function createWishlistItem(
  db: D1Database,
  actorMemberId: string,
  wishlistId: string,
  input: ItemInput
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const targetWishlistId = requireUuid(wishlistId, 'The wishlist');
  const item = normaliseItemInput(input);
  const visibility = readVisibility(input.visibility);
  if (visibility) requireVisibilityConfirmation(input, visibility);

  const result = await db
    .prepare(
      `INSERT INTO items (
         id, wishlist_id, title, notes, product_url, image_url,
         price_amount_minor, price_currency, priority, position, created_by_member_id, visibility
       )
       SELECT
         ?1, wishlists.id, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
         COALESCE((
           SELECT MAX(existing_items.position) + 1
           FROM items AS existing_items
           WHERE existing_items.wishlist_id = wishlists.id
         ), 0),
         ?9,
         CASE WHEN owners.id = ?9 THEN 'everyone' ELSE COALESCE(?11, 'only-creator') END
       FROM wishlists
       INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
       WHERE wishlists.id = ?10 AND owners.disabled_at IS NULL
         AND (?11 IS NULL OR ?11 = 'everyone' OR owners.id <> ?9)
         AND EXISTS (SELECT 1 FROM members WHERE id = ?9 AND disabled_at IS NULL)`
    )
    .bind(
      crypto.randomUUID(),
      item.title,
      item.notes,
      item.productUrl,
      item.imageUrl,
      item.priceAmountMinor,
      item.priceCurrency,
      item.priority,
      actorId,
      targetWishlistId,
      visibility
    )
    .run();

  requireChanged(result, 'We couldn’t find that wishlist. Refresh the page and try again.');
}

export async function createWishlistItems(
  db: D1Database,
  actorMemberId: string,
  wishlistIds: readonly unknown[],
  input: ItemInput
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');

  if (wishlistIds.length < 1) {
    throw new WishlistInputError('Choose at least one wishlist.');
  }

  if (wishlistIds.length > 50) {
    throw new WishlistInputError('Choose up to 50 wishlists at a time.');
  }

  const targetWishlistIds = [
    ...new Set(wishlistIds.map((wishlistId) => requireUuid(wishlistId, 'The wishlist')))
  ];
  const item = normaliseItemInput(input);
  const selectedValues = targetWishlistIds.map(() => '(?, ?)').join(', ');
  const selectedBindings = targetWishlistIds.flatMap((wishlistId) => [
    wishlistId,
    crypto.randomUUID()
  ]);

  const result = await db
    .prepare(
      `WITH selected_wishlists (wishlist_id, item_id) AS (
         VALUES ${selectedValues}
       )
       INSERT INTO items (
         id, wishlist_id, title, notes, product_url, image_url,
         price_amount_minor, price_currency, priority, position, created_by_member_id, visibility
       )
       SELECT
         selected_wishlists.item_id,
         wishlists.id,
         ?, ?, ?, ?, ?, ?, ?,
         COALESCE((
           SELECT MAX(existing_items.position) + 1
           FROM items AS existing_items
           WHERE existing_items.wishlist_id = wishlists.id
         ), 0),
         actor.id,
         CASE WHEN wishlists.owner_member_id = actor.id THEN 'everyone' ELSE 'only-creator' END
       FROM selected_wishlists
       INNER JOIN wishlists ON wishlists.id = selected_wishlists.wishlist_id
       CROSS JOIN (SELECT ? AS id) AS actor
       WHERE EXISTS (SELECT 1 FROM members WHERE id = actor.id AND disabled_at IS NULL)
       AND (
         SELECT COUNT(*)
         FROM selected_wishlists AS requested_wishlists
       ) = (
         SELECT COUNT(*)
         FROM selected_wishlists AS available_wishlists
         INNER JOIN wishlists AS existing_wishlists
           ON existing_wishlists.id = available_wishlists.wishlist_id
         INNER JOIN members AS owners ON owners.id = existing_wishlists.owner_member_id
         WHERE owners.disabled_at IS NULL
       )`
    )
    .bind(
      ...selectedBindings,
      item.title,
      item.notes,
      item.productUrl,
      item.imageUrl,
      item.priceAmountMinor,
      item.priceCurrency,
      item.priority,
      actorId
    )
    .run();

  if (!result.success || result.meta.changes !== targetWishlistIds.length) {
    throw new WishlistInputError(
      'We couldn’t find every wishlist. Refresh the page and choose them again.'
    );
  }
}

export async function updateWishlistItem(
  db: D1Database,
  actorMemberId: string,
  itemId: string,
  input: ItemInput
): Promise<void> {
  const targetItemId = requireUuid(itemId, 'The item');
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const item = normaliseItemInput(input);
  const visibility = readVisibility(input.visibility);
  const previous = readVisibility(input.previousVisibility);
  if (visibility) {
    if (!previous)
      throw new WishlistInputError('Refresh the page before changing who can see this wish.');
    requireVisibilityConfirmation(input, visibility, previous);
  }

  const result = await db
    .prepare(
      `UPDATE items
       SET
         title = ?1,
         notes = ?2,
         product_url = ?3,
         image_url = ?4,
         price_amount_minor = ?5,
         price_currency = ?6,
         priority = ?7,
         visibility = COALESCE(?10, visibility),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?8
         AND (?10 IS NULL OR visibility = ?11)
         AND EXISTS (SELECT 1 FROM members WHERE id = ?9 AND disabled_at IS NULL)
         AND EXISTS (
         SELECT 1 FROM wishlists
         INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
         WHERE wishlists.id = items.wishlist_id AND owners.disabled_at IS NULL
           AND ${visibleWish('?9')}
           AND (
             ?10 IS NULL OR (
               owners.id NOT IN (?9, items.created_by_member_id)
               AND (?10 <> 'only-creator' OR items.created_by_member_id = ?9)
             )
           )
       )`
    )
    .bind(
      item.title,
      item.notes,
      item.productUrl,
      item.imageUrl,
      item.priceAmountMinor,
      item.priceCurrency,
      item.priority,
      targetItemId,
      actorId,
      visibility,
      previous
    )
    .run();

  requireChanged(result, 'We couldn’t save that wish. It may have been changed or removed.');
}

export async function deleteWishlistItem(
  db: D1Database,
  actorMemberId: string,
  itemId: string
): Promise<void> {
  const targetItemId = requireUuid(itemId, 'The item');
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const deletedId = await db
    .prepare(
      `DELETE FROM items WHERE id = ?1
       AND EXISTS (SELECT 1 FROM members WHERE id = ?2 AND disabled_at IS NULL)
       AND EXISTS (
         SELECT 1 FROM wishlists
         INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
         WHERE wishlists.id = items.wishlist_id AND owners.disabled_at IS NULL
           AND ${visibleWish('?2')}
       ) RETURNING id`
    )
    .bind(targetItemId, actorId)
    .first<string>('id');

  if (!deletedId) {
    throw new WishlistInputError('We couldn’t find that wish. It may have been removed.');
  }
}

export async function claimWishlistItem(
  db: D1Database,
  actorMemberId: string,
  itemId: string
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const targetItemId = requireUuid(itemId, 'The item');

  const result = await db
    .prepare(
      `INSERT INTO claims (item_id, claimed_by_member_id)
       SELECT items.id, ?1
       FROM items
       INNER JOIN wishlists ON wishlists.id = items.wishlist_id
       INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
       WHERE items.id = ?2
         AND wishlists.owner_member_id <> ?1
         AND owners.disabled_at IS NULL
         AND ${visibleWish('?1')}
         AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND disabled_at IS NULL)
       ON CONFLICT (item_id) DO NOTHING`
    )
    .bind(actorId, targetItemId)
    .run();

  await requireReservationChanged(
    db,
    result,
    actorId,
    targetItemId,
    'Someone may already be getting this, or it may be on your own wishlist.'
  );
}

export async function setOwnClaimState(
  db: D1Database,
  actorMemberId: string,
  itemId: string,
  state: ClaimState
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const targetItemId = requireUuid(itemId, 'The item');

  if (!CLAIM_STATES.includes(state)) {
    throw new WishlistInputError('We couldn’t update this gift. Refresh the page and try again.');
  }

  const result = await db
    .prepare(
      `UPDATE claims
       SET state = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE item_id = ?2 AND claimed_by_member_id = ?3
         AND EXISTS (SELECT 1 FROM members WHERE id = ?3 AND disabled_at IS NULL)
         AND EXISTS (
           SELECT 1 FROM items
           INNER JOIN wishlists ON wishlists.id = items.wishlist_id
           INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
           WHERE items.id = claims.item_id AND owners.disabled_at IS NULL
             AND ${visibleWish('?3')}
         )`
    )
    .bind(state, targetItemId, actorId)
    .run();

  await requireReservationChanged(
    db,
    result,
    actorId,
    targetItemId,
    'Only the person getting this gift can update its status.'
  );
}

export async function unclaimWishlistItem(
  db: D1Database,
  actorMemberId: string,
  itemId: string
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const targetItemId = requireUuid(itemId, 'The item');
  const result = await db
    .prepare(
      `DELETE FROM claims WHERE item_id = ?1 AND claimed_by_member_id = ?2
         AND EXISTS (SELECT 1 FROM members WHERE id = ?2 AND disabled_at IS NULL)
         AND EXISTS (
           SELECT 1 FROM items
           INNER JOIN wishlists ON wishlists.id = items.wishlist_id
           INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
           WHERE items.id = claims.item_id AND owners.disabled_at IS NULL
             AND ${visibleWish('?2')}
         )`
    )
    .bind(targetItemId, actorId)
    .run();

  await requireReservationChanged(
    db,
    result,
    actorId,
    targetItemId,
    'Only the person getting this gift can leave it for someone else.'
  );
}

/** Only the organiser's picker needs sign-in emails to distinguish namesakes. */
export async function listGuestClaimBuyers(
  db: D1Database,
  actorMemberId: string,
  wishlistId: string
): Promise<FamilyWishlist['owner'][]> {
  const { results } = await db
    .prepare(
      `SELECT buyers.id, CASE WHEN COUNT(*) OVER (PARTITION BY buyers.display_name COLLATE NOCASE) > 1
         THEN buyers.display_name || ' (' || buyers.email || ')' ELSE buyers.display_name END AS displayName
       FROM members AS buyers
       JOIN wishlists ON wishlists.id = ?1
       JOIN members AS owners ON owners.id = wishlists.owner_member_id
       WHERE buyers.disabled_at IS NULL AND owners.disabled_at IS NULL
         AND owners.id NOT IN (buyers.id, ?2)
         AND EXISTS (SELECT 1 FROM members WHERE id = ?2 AND role = 'admin' AND disabled_at IS NULL)
       ORDER BY buyers.display_name COLLATE NOCASE, buyers.email`
    )
    .bind(wishlistId, actorMemberId)
    .all<FamilyWishlist['owner']>();
  return results;
}

export async function assignGuestClaim(
  db: D1Database,
  actorMemberId: string,
  wishlistId: string,
  itemId: string,
  buyerId: string,
  guestReservedAt: string
): Promise<void> {
  const result = await db
    .prepare(
      `UPDATE claims
       SET claimed_by_member_id = ?1, guest_token_hash = NULL, share_link_name = NULL,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE item_id = ?2 AND guest_token_hash IS NOT NULL AND created_at = ?3
         AND EXISTS (SELECT 1 FROM members WHERE id = ?4 AND role = 'admin' AND disabled_at IS NULL)
         AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND disabled_at IS NULL)
         AND EXISTS (
           SELECT 1 FROM items
           JOIN wishlists ON wishlists.id = items.wishlist_id
           JOIN members AS owners ON owners.id = wishlists.owner_member_id
           WHERE items.id = claims.item_id AND wishlists.id = ?5
             AND owners.disabled_at IS NULL AND owners.id NOT IN (?1, ?4)
             AND ${visibleWish('?4')} AND ${visibleWish('?1')}
         )`
    )
    .bind(
      requireUuid(buyerId, 'The selected family member'),
      requireUuid(itemId, 'The item'),
      guestReservedAt,
      requireUuid(actorMemberId, 'The signed-in member'),
      requireUuid(wishlistId, 'The wishlist')
    )
    .run();
  requireChanged(
    result,
    'This reservation could not be assigned. Refresh the wishlist and try again.'
  );
}

/** Recover an abandoned guest reservation without exposing it to its wishlist owner. */
export async function releaseGuestClaim(
  db: D1Database,
  actorMemberId: string,
  itemId: string
): Promise<void> {
  const actorId = requireUuid(actorMemberId, 'The signed-in member');
  const id = requireUuid(itemId, 'The item');
  const result = await db
    .prepare(
      `DELETE FROM claims WHERE item_id = ?2 AND guest_token_hash IS NOT NULL
    AND EXISTS (SELECT 1 FROM items INNER JOIN wishlists ON wishlists.id = items.wishlist_id
      INNER JOIN members AS owners ON owners.id = wishlists.owner_member_id
      WHERE items.id = claims.item_id AND owners.disabled_at IS NULL AND owners.id <> ?1
        AND ${visibleWish('?1')})
    AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND disabled_at IS NULL)`
    )
    .bind(actorId, id)
    .run();
  requireChanged(result, 'Only another family member can clear a guest reservation.');
}
