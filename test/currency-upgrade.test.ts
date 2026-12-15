import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

import { getFamilyCurrency, setFamilyCurrency } from '../app/lib/db/family-settings';
import { ensureMemberForEmail } from '../app/lib/db/members';
import { createFamilyShareLink, getSharedWishlists } from '../app/lib/db/shared-wishlists';
import { listFamilyWishlists, updateWishlistItem } from '../app/lib/db/wishlists';
import { FIRST_LOGIN_SCHEMA_QUERY } from '../scripts/check-setup';
import { inviteAndProvisionMember } from './family-fixtures';

it('upgrades a household at 0016 with priced wishes and a live guest reservation', async () => {
  const db = env.UPGRADE_DB;
  await applyD1Migrations(
    db,
    env.TEST_MIGRATIONS.filter((m) => m.name <= '0016_link_reservations.sql')
  );
  const admin = await ensureMemberForEmail(db, 'organiser@example.com', 'organiser@example.com');
  const owner = await inviteAndProvisionMember(db, admin, 'owner@example.com');
  const oldInsert = (id: string, minor: number) =>
    db
      .prepare(
        `INSERT INTO items (id, wishlist_id, title, created_by_member_id, price_amount_minor, price_currency)
     VALUES (?1, ?2, 'Book', ?3, ?4, 'GBP')`
      )
      .bind(id, owner.wishlistId, owner.id, minor)
      .run();
  const book = crypto.randomUUID();
  await oldInsert(book, 1499);
  const { token, shareLinkId } = await createFamilyShareLink(
    db,
    admin.id,
    [owner.wishlistId],
    'Grandparents'
  );
  await db
    .prepare(
      `INSERT INTO claims (item_id, guest_token_hash, state, share_link_name)
    SELECT ?1, token_hash, 'purchased', name FROM family_share_links WHERE id = ?2`
    )
    .bind(book, shareLinkId)
    .run();
  const claim = await db.prepare('SELECT * FROM claims WHERE item_id = ?1').bind(book).first();
  await expect(db.prepare(FIRST_LOGIN_SCHEMA_QUERY).all()).rejects.toThrow(
    /family_settings|items.visibility/
  );

  await applyD1Migrations(db, env.TEST_MIGRATIONS);
  expect((await db.prepare(FIRST_LOGIN_SCHEMA_QUERY).all()).results).toEqual([]);
  expect(await getFamilyCurrency(db)).toBe('GBP');
  expect((await getSharedWishlists(db, token))[0].items).toMatchObject([
    { id: book, priceAmountMinor: 1499, priceCurrency: 'GBP', reservation: 'bought' }
  ]);
  // The previous Worker may still be serving requests after the migration finishes.
  const duringUpgrade = crypto.randomUUID();
  await oldInsert(duringUpgrade, 0);
  await setFamilyCurrency(db, admin.id, 'JPY');
  await applyD1Migrations(db, env.TEST_MIGRATIONS);
  expect(await getFamilyCurrency(db)).toBe('JPY');
  await updateWishlistItem(db, owner.id, book, {
    title: 'Illustrated book',
    notes: '',
    priority: 'normal',
    productUrl: '',
    imageUrl: '',
    price: '14.99',
    priceCurrency: 'GBP'
  });

  const [shared] = await getSharedWishlists(db, token);
  expect(shared.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: book,
        priceAmountMinor: 1499,
        priceCurrency: 'GBP',
        reservation: 'bought'
      }),
      expect.objectContaining({ id: duringUpgrade, priceAmountMinor: 0, priceCurrency: 'GBP' })
    ])
  );
  expect(await db.prepare('SELECT * FROM claims WHERE item_id = ?1').bind(book).first()).toEqual(
    claim
  );
  const [own] = await listFamilyWishlists(db, owner.id);
  expect(own.items).toHaveLength(2);
  expect(own.items.every((item) => !('claim' in item))).toBe(true);
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
});
