import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

import { setFamilyCurrency } from '../app/lib/db/family-settings';
import { ensureMemberForEmail } from '../app/lib/db/members';
import { listFamilyWishlists, updateWishlistItem } from '../app/lib/db/wishlists';
import { FIRST_LOGIN_SCHEMA_QUERY } from '../scripts/check-setup';
import { inviteAndProvisionMember } from './family-fixtures';

const organiser = 'organiser@example.com';
const wish = {
  title: 'Gift idea',
  productUrl: '',
  imageUrl: '',
  priority: 'normal',
  notes: '',
  price: '1540',
  priceCurrency: 'JPY'
};

it('upgrades 0017 without changing old labels, prices or reservations and isolates restricted rows from the previous Worker', async () => {
  const db = env.UPGRADE_DB;
  await applyD1Migrations(
    db,
    env.TEST_MIGRATIONS.filter((m) => m.name <= '0017_family_settings.sql')
  );
  const author = await ensureMemberForEmail(db, organiser, organiser);
  const recipient = await inviteAndProvisionMember(db, author, 'sam@example.com');
  const buyer = await inviteAndProvisionMember(db, author, 'pat@example.com');
  await setFamilyCurrency(db, author.id, 'JPY');
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO items(id,wishlist_id,title,price_amount_minor,price_currency,created_by_member_id,position)
    VALUES (?1,?2,'Legacy gift',1540,'JPY',?3,42)`
    )
    .bind(id, recipient.wishlistId, author.id)
    .run();
  await db
    .prepare("INSERT INTO claims(item_id,claimed_by_member_id,state) VALUES (?1,?2,'purchased')")
    .bind(id, buyer.id)
    .run();
  await expect(db.prepare(FIRST_LOGIN_SCHEMA_QUERY).all()).rejects.toThrow();
  await applyD1Migrations(db, env.TEST_MIGRATIONS);
  const read = async (viewer: string) =>
    (await listFamilyWishlists(db, viewer)).find((list) => list.id === recipient.wishlistId)
      ?.items[0];
  expect(await read(recipient.id)).toMatchObject({
    visibility: 'everyone',
    claimVisibility: 'hidden',
    priceCurrency: 'JPY',
    priceAmountMinor: 1540
  });
  expect(await read(recipient.id)).not.toHaveProperty('addedBy');
  expect(await read(recipient.id)).not.toHaveProperty('position');
  expect(await read(author.id)).toMatchObject({
    visibilityControl: 'creator',
    claim: { state: 'purchased' }
  });
  expect(await read(buyer.id)).not.toHaveProperty('visibilityControl');
  const legacyJoin =
    'SELECT items.id FROM items JOIN wishlists ON items.wishlist_id = wishlists.id WHERE items.id = ?1';
  expect(await db.prepare(legacyJoin).bind(id).first('id')).toBe(id);
  await expect(
    db.prepare("UPDATE items SET visibility='only-creator' WHERE id = ?1").bind(id).run()
  ).rejects.toThrow();
  for (const [previousVisibility, visibility] of [
    ['everyone', 'except-recipient'],
    ['except-recipient', 'only-creator']
  ]) {
    await updateWishlistItem(db, author.id, id, {
      ...wish,
      previousVisibility,
      visibility,
      confirmRestriction: 'yes'
    });
    expect(await db.prepare(legacyJoin).bind(id).first()).toBeNull();
    const stale = await db
      .prepare(`DELETE FROM claims WHERE item_id IN (${legacyJoin})`)
      .bind(id)
      .run();
    expect(stale.meta.changes).toBe(0);
    expect(await read(recipient.id)).toBeUndefined();
  }
  await applyD1Migrations(db, env.TEST_MIGRATIONS);
  expect(await read(buyer.id)).toBeUndefined();
  expect(await read(author.id)).toMatchObject({
    visibility: 'only-creator',
    claim: { state: 'purchased' }
  });
  await updateWishlistItem(db, author.id, id, {
    ...wish,
    previousVisibility: 'only-creator',
    visibility: 'everyone',
    confirmReveal: 'yes'
  });
  expect(await db.prepare(legacyJoin).bind(id).first('id')).toBe(id);
  expect(await read(recipient.id)).not.toHaveProperty('claim');
  expect(await read(buyer.id)).toMatchObject({
    claim: { state: 'purchased', isClaimedByViewer: true }
  });
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
});
