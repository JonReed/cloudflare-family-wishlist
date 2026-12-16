import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { ensureMemberForEmail, type MemberWithWishlist } from '../app/lib/db/members';
import {
  claimWishlistItem,
  createWishlistItem,
  createWishlistItems,
  deleteWishlistItem,
  listFamilyWishlists,
  setOwnClaimState,
  unclaimWishlistItem,
  updateWishlistItem,
  type ItemInput
} from '../app/lib/db/wishlists';
import { setWishSettings } from '../app/lib/db/family-settings';
import { changeGuestClaim } from '../app/lib/db/guest-claims';
import {
  createFamilyShareLink,
  createWishlistShareLink,
  getSharedWishlists
} from '../app/lib/db/shared-wishlists';
import { inviteAndProvisionMember } from './family-fixtures';

function itemInput(overrides: Partial<ItemInput> = {}): ItemInput {
  return {
    title: 'A thoughtful present',
    notes: '',
    productUrl: '',
    imageUrl: '',
    price: '',
    priority: 'normal',
    ...overrides
  };
}

async function createMember(email: string): Promise<MemberWithWishlist> {
  const existingAdmin = await env.DB.prepare(
    `SELECT email FROM members WHERE role = 'admin' LIMIT 1`
  ).first<{ email: string }>();

  if (!existingAdmin) return ensureMemberForEmail(env.DB, email, email);
  const admin = await ensureMemberForEmail(env.DB, existingAdmin.email);
  if (admin.email === email.trim().toLowerCase()) return admin;
  return inviteAndProvisionMember(env.DB, admin, email);
}

describe('wishlist service', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE family_settings SET visibility_editors = 'creator', show_new_creators = 1"
      ),
      env.DB.prepare('DELETE FROM product_lookup_limits'),
      env.DB.prepare('DELETE FROM family_share_link_wishlists'),
      env.DB.prepare('DELETE FROM family_share_links'),
      env.DB.prepare('DELETE FROM wishlist_share_links'),
      env.DB.prepare('DELETE FROM claims'),
      env.DB.prepare('DELETE FROM items'),
      env.DB.prepare('DELETE FROM wishlists'),
      env.DB.prepare('DELETE FROM family_invitations'),
      env.DB.prepare('DELETE FROM members')
    ]);
  });

  it.each([
    [{ title: '' }, 'wish a name'],
    [{ title: 'x'.repeat(161) }, 'wish a name'],
    [{ notes: 'x'.repeat(2001) }, 'extra details'],
    [{ productUrl: 'javascript:alert(1)' }, 'link doesn’t look right'],
    [{ productUrl: 'https://user:secret@example.com/gift' }, 'link doesn’t look right'],
    [{ imageUrl: 'http://example.com/gift.jpg' }, 'picture link doesn’t look right'],
    [{ imageUrl: 'https://127.0.0.1/gift.jpg' }, 'picture link doesn’t look right'],
    [{ imageUrl: 'https://user:secret@example.com/gift.jpg' }, 'picture link doesn’t look right'],
    [{ price: '-1' }, 'price in GBP'],
    [{ price: '12.345' }, 'price in GBP'],
    [{ price: '10000000' }, 'price in GBP'],
    [{ priority: 'urgent' }, 'options shown']
  ])('rejects invalid item input: %o', async (overrides, message) => {
    const member = await createMember('owner@example.com');

    await expect(
      createWishlistItem(env.DB, member.id, member.wishlistId, itemInput(overrides))
    ).rejects.toThrow(message);
  });

  it('rejects malformed resource identifiers before querying', async () => {
    const member = await createMember('owner@example.com');

    await expect(
      createWishlistItem(env.DB, member.id, 'not-a-wishlist', itemInput())
    ).rejects.toThrow('wishlist is invalid');
    await expect(deleteWishlistItem(env.DB, member.id, '1')).rejects.toThrow('item is invalid');
  });

  it('creates, normalises, updates and deletes an item', async () => {
    const member = await createMember('owner@example.com');
    await createWishlistItem(
      env.DB,
      member.id,
      member.wishlistId,
      itemInput({
        title: '  Red scarf  ',
        notes: '  Warm, not itchy  ',
        productUrl: ' https://example.com/scarf?q=red ',
        imageUrl: ' https://cdn.example.com/scarf-large.webp ',
        price: '24.5',
        priority: 'high'
      })
    );

    let view = await listFamilyWishlists(env.DB, member.id);
    expect(view).toHaveLength(1);
    expect(view[0]?.isOwn).toBe(true);
    expect(view[0]?.items[0]).toMatchObject({
      title: 'Red scarf',
      notes: 'Warm, not itchy',
      productUrl: 'https://example.com/scarf?q=red',
      imageUrl: 'https://cdn.example.com/scarf-large.webp',
      priceAmountMinor: 2450,
      priceCurrency: 'GBP',
      priority: 'high',
      claimVisibility: 'hidden'
    });

    const itemId = view[0]?.items[0]?.id;
    expect(itemId).toBeTruthy();
    await updateWishlistItem(
      env.DB,
      member.id,
      itemId,
      itemInput({ title: 'Blue scarf', price: '0', priority: 'low' })
    );

    view = await listFamilyWishlists(env.DB, member.id);
    expect(view[0]?.items[0]).toMatchObject({
      title: 'Blue scarf',
      productUrl: null,
      imageUrl: null,
      priceAmountMinor: 0,
      priceCurrency: 'GBP',
      priority: 'low'
    });

    await deleteWishlistItem(env.DB, member.id, itemId);
    view = await listFamilyWishlists(env.DB, member.id);
    expect(view[0]?.items).toEqual([]);
  });

  it('defaults to Everyone for both your own and other selected lists', async () => {
    const alex = await createMember('alex@example.com');
    const robin = await createMember('robin@example.com');

    await createWishlistItems(
      env.DB,
      alex.id,
      [alex.wishlistId, robin.wishlistId, robin.wishlistId],
      itemInput({
        title: 'Board game',
        productUrl: 'https://example.com/game',
        imageUrl: 'https://cdn.example.com/game.webp'
      })
    );

    const view = await listFamilyWishlists(env.DB, alex.id);
    expect(view).toHaveLength(2);
    expect(view.map((wishlist) => wishlist.items.map((item) => item.title))).toEqual([
      ['Board game'],
      ['Board game']
    ]);
    expect(view.every((wishlist) => wishlist.items[0]?.imageUrl?.endsWith('/game.webp'))).toBe(
      true
    );
    expect(view[0]?.items[0]?.id).not.toBe(view[1]?.items[0]?.id);
    expect(view.map((list) => list.items[0]?.visibility)).toEqual(['everyone', 'everyone']);
    const received = (await listFamilyWishlists(env.DB, robin.id)).find(
      (list) => list.isOwn
    )?.items;
    expect(received).toMatchObject([
      { title: 'Board game', visibility: 'everyone', claimVisibility: 'hidden' }
    ]);
    expect(received?.[0]).not.toHaveProperty('claim');
  });

  it('adds nothing when any selected family list no longer exists', async () => {
    const alex = await createMember('alex@example.com');
    const robin = await createMember('robin@example.com');
    const missingWishlistId = crypto.randomUUID();

    await expect(
      createWishlistItems(
        env.DB,
        alex.id,
        [alex.wishlistId, missingWishlistId, robin.wishlistId],
        itemInput({ title: 'Shared idea' })
      )
    ).rejects.toThrow('find every wishlist');

    const view = await listFamilyWishlists(env.DB, alex.id);
    expect(view.every((wishlist) => wishlist.items.length === 0)).toBe(true);
  });

  it('applies only one of two competing audience changes from the same starting point', async () => {
    const author = await createMember('author@example.com');
    const recipient = await createMember('recipient@example.com');
    const gift = itemInput({ visibility: 'except-recipient' });
    await createWishlistItem(env.DB, author.id, recipient.wishlistId, gift);
    const read = async (viewer: string) =>
      (await listFamilyWishlists(env.DB, viewer)).find((list) => list.id === recipient.wishlistId)
        ?.items;
    const item = (await read(author.id))?.[0];
    if (!item) throw new Error('Gift missing');
    const update = (visibility: string) =>
      updateWishlistItem(env.DB, author.id, item.id, {
        ...gift,
        previousVisibility: 'except-recipient',
        visibility,
        confirmReveal: 'yes',
        confirmRestriction: 'yes'
      });
    const results = await Promise.allSettled([update('everyone'), update('only-creator')]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await read(recipient.id)).toHaveLength(results[0].status === 'fulfilled' ? 1 : 0);
  });

  it('filters gift ideas by viewer for reads, counts and mutations', async () => {
    const creator = await createMember('creator@example.com');
    const recipient = await createMember('recipient@example.com');
    const relative = await createMember('relative@example.com');
    const read = async (viewerId: string) =>
      (await listFamilyWishlists(env.DB, viewerId)).find(
        (list) => list.id === recipient.wishlistId
      );
    const gift = itemInput({ title: 'Secret gift' });
    await createWishlistItem(env.DB, creator.id, recipient.wishlistId, {
      ...gift,
      visibility: 'only-creator'
    });
    const item = (await read(creator.id))?.items[0];
    if (!item) throw new Error('Expected gift idea');
    expect(item).toMatchObject({ visibility: 'only-creator', addedBy: { isViewer: true } });
    expect((await read(recipient.id))?.items).toEqual([]);
    expect((await read(relative.id))?.items).toEqual([]);

    await expect(updateWishlistItem(env.DB, relative.id, item.id, gift)).rejects.toThrow();
    await expect(deleteWishlistItem(env.DB, recipient.id, item.id)).rejects.toThrow();
    await expect(claimWishlistItem(env.DB, relative.id, item.id)).rejects.toThrow();

    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...gift,
      previousVisibility: 'only-creator',
      visibility: 'except-recipient'
    });
    expect((await read(recipient.id))?.items).toEqual([]);
    expect((await read(relative.id))?.items[0]).toMatchObject({
      visibility: 'except-recipient',
      addedBy: { displayName: creator.displayName, isViewer: false }
    });
    const reveal = { ...gift, previousVisibility: 'except-recipient', visibility: 'everyone' };
    await expect(updateWishlistItem(env.DB, relative.id, item.id, reveal)).rejects.toThrow(
      'confirm'
    );
    expect((await read(relative.id))?.items[0]).not.toHaveProperty('visibilityControl');
    await expect(
      updateWishlistItem(env.DB, relative.id, item.id, { ...reveal, confirmReveal: 'yes' })
    ).rejects.toThrow('couldn’t save');
    await setWishSettings(env.DB, creator.id, 'family', 'show', 'creator', 'show');
    expect((await read(relative.id))?.items[0]?.visibilityControl).toBe('family');
    await updateWishlistItem(env.DB, relative.id, item.id, { ...reveal, confirmReveal: 'yes' });
    await claimWishlistItem(env.DB, relative.id, item.id);
    const recipientItem = (await read(recipient.id))?.items[0];
    expect(recipientItem).toMatchObject({ visibility: 'everyone', claimVisibility: 'hidden' });
    expect(recipientItem).not.toHaveProperty('claim');

    const restrict = { ...gift, previousVisibility: 'everyone', visibility: 'only-creator' };
    await expect(updateWishlistItem(env.DB, creator.id, item.id, restrict)).rejects.toThrow(
      'confirm'
    );
    await expect(
      updateWishlistItem(env.DB, relative.id, item.id, { ...restrict, confirmRestriction: 'yes' })
    ).rejects.toThrow('couldn’t save');
    await expect(
      updateWishlistItem(env.DB, recipient.id, item.id, {
        ...restrict,
        visibility: 'except-recipient',
        confirmRestriction: 'yes'
      })
    ).rejects.toThrow('couldn’t save');
    expect((await read(relative.id))?.items[0]?.visibility).toBe('everyone');
    expect((await read(recipient.id))?.items[0]?.visibility).toBe('everyone');

    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...restrict,
      confirmRestriction: 'yes'
    });
    expect((await read(recipient.id))?.items).toEqual([]);
    expect((await read(relative.id))?.items).toEqual([]);
    await expect(unclaimWishlistItem(env.DB, relative.id, item.id)).rejects.toThrow();
    await expect(setOwnClaimState(env.DB, relative.id, item.id, 'purchased')).rejects.toThrow();
    await expect(claimWishlistItem(env.DB, creator.id, item.id)).rejects.toThrow();
    await expect(
      updateWishlistItem(env.DB, creator.id, item.id, { ...reveal, confirmReveal: 'yes' })
    ).rejects.toThrow();
    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...reveal,
      previousVisibility: 'only-creator',
      confirmReveal: 'yes'
    });
  });

  it('explains why a signed-in buyer cannot update a reservation from an old tab', async () => {
    const creator = await createMember('creator@example.com');
    const recipient = await createMember('recipient@example.com');
    const buyer = await createMember('buyer@example.com');
    const gift = itemInput({ visibility: 'everyone', confirmReveal: 'yes' });
    await createWishlistItem(env.DB, creator.id, recipient.wishlistId, gift);
    const loadWishes = async () =>
      (await listFamilyWishlists(env.DB, buyer.id)).find((list) => list.id === recipient.wishlistId)
        ?.items;
    const item = (await loadWishes())?.[0];
    if (!item) throw new Error('Expected a visible gift.');
    await claimWishlistItem(env.DB, buyer.id, item.id);

    const oldTabItem = (await loadWishes())?.[0];
    if (!oldTabItem) throw new Error('Expected the reserved gift in the buyer’s old tab.');
    expect(oldTabItem).toMatchObject({
      claim: { isClaimedByViewer: true, state: 'claimed' }
    });

    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...gift,
      previousVisibility: 'everyone',
      visibility: 'only-creator',
      confirmRestriction: 'yes'
    });

    await expect(setOwnClaimState(env.DB, buyer.id, oldTabItem.id, 'purchased')).rejects.toThrow(
      'That gift is no longer visible to you.'
    );
    expect(await loadWishes()).toEqual([]);
    expect(
      await env.DB.prepare('SELECT state FROM claims WHERE item_id = ?1').bind(item.id).first()
    ).toEqual({ state: 'claimed' });
  });

  it('hides restricted items and protects guest reservations on both kinds of links', async () => {
    const creator = await createMember('creator@example.com');
    const recipient = await createMember('recipient@example.com');
    const guestLink = await createWishlistShareLink(
      env.DB,
      creator.id,
      recipient.wishlistId,
      'Guest'
    );
    const { token: groupLink } = await createFamilyShareLink(
      env.DB,
      creator.id,
      [recipient.wishlistId],
      'Group'
    );
    const gift = itemInput({ title: 'Guest gift', visibility: 'everyone' });
    await createWishlistItem(env.DB, creator.id, recipient.wishlistId, gift);
    const item = (await getSharedWishlists(env.DB, guestLink))[0]?.items[0];
    if (!item) throw new Error('Expected shared gift');
    expect(item).not.toHaveProperty('addedBy');
    expect(item).not.toHaveProperty('creatorId');
    await changeGuestClaim(env.DB, guestLink, item.id, 'claim');
    await changeGuestClaim(env.DB, guestLink, item.id, 'bought');
    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...gift,
      visibility: 'only-creator',
      previousVisibility: 'everyone',
      confirmRestriction: 'yes'
    });
    for (const link of [guestLink, groupLink]) {
      expect((await getSharedWishlists(env.DB, link))[0]?.items).toEqual([]);
      for (const intent of ['claim', 'release', 'bought', 'unbought']) {
        await expect(changeGuestClaim(env.DB, link, item.id, intent)).rejects.toThrow();
      }
    }
    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...gift,
      visibility: 'except-recipient',
      previousVisibility: 'only-creator'
    });
    expect((await getSharedWishlists(env.DB, guestLink))[0]?.items).toEqual([]);
    await updateWishlistItem(env.DB, creator.id, item.id, {
      ...gift,
      previousVisibility: 'except-recipient',
      confirmReveal: 'yes'
    });
    expect((await getSharedWishlists(env.DB, guestLink))[0]?.items[0]?.reservation).toBe('bought');
    expect((await getSharedWishlists(env.DB, groupLink))[0]?.items[0]?.reservation).toBe(
      'reserved'
    );
  });

  it('validates the audience and keeps recipient-authored wishes visible', async () => {
    const recipient = await createMember('recipient@example.com');
    const relative = await createMember('relative@example.com');
    await expect(
      createWishlistItem(
        env.DB,
        relative.id,
        recipient.wishlistId,
        itemInput({ visibility: 'friends' })
      )
    ).rejects.toThrow('who can see');
    await expect(
      createWishlistItem(
        env.DB,
        recipient.id,
        recipient.wishlistId,
        itemInput({ visibility: 'only-creator' })
      )
    ).rejects.toThrow('wishlist');
    await createWishlistItem(env.DB, recipient.id, recipient.wishlistId, itemInput());
    const item = (await listFamilyWishlists(env.DB, recipient.id))[0]?.items[0];
    if (!item) throw new Error('Expected recipient-authored wish');
    expect(item.visibility).toBe('everyone');
    expect(item.addedBy).toEqual({
      displayName: recipient.displayName,
      isViewer: true,
      isWishlistOwner: true
    });
    const relativeLists = await listFamilyWishlists(env.DB, relative.id);
    expect(
      relativeLists.find((list) => list.id === recipient.wishlistId)?.items[0]?.addedBy
    ).toEqual({
      displayName: recipient.displayName,
      isViewer: false,
      isWishlistOwner: true
    });
    await expect(
      updateWishlistItem(
        env.DB,
        relative.id,
        item.id,
        itemInput({
          visibility: 'except-recipient',
          previousVisibility: 'everyone',
          confirmRestriction: 'yes'
        })
      )
    ).rejects.toThrow();
  });

  it('requires at least one list and limits bookmarklet bulk adds', async () => {
    const member = await createMember('owner@example.com');

    await expect(createWishlistItems(env.DB, member.id, [], itemInput())).rejects.toThrow(
      'at least one wishlist'
    );
    await expect(
      createWishlistItems(
        env.DB,
        member.id,
        Array.from({ length: 51 }, () => crypto.randomUUID()),
        itemInput()
      )
    ).rejects.toThrow('up to 50 wishlists');
  });

  it('shows every family wishlist with the viewer first', async () => {
    const alex = await createMember('alex@example.com');
    const robin = await createMember('robin@example.com');

    const view = await listFamilyWishlists(env.DB, robin.id);

    expect(view.map((wishlist) => wishlist.owner.id)).toEqual([robin.id, alex.id]);
    expect(view.map((wishlist) => wishlist.isOwn)).toEqual([true, false]);
  });

  it('orders top wishes first and newest wishes first within each priority', async () => {
    const member = await createMember('owner@example.com');
    const wishes = [
      ['Older ordinary wish', 'normal', '2026-01-02T10:00:00.000Z'],
      ['Newer nice-to-have', 'low', '2026-01-06T10:00:00.000Z'],
      ['Older top wish', 'high', '2026-01-01T10:00:00.000Z'],
      ['Newer ordinary wish', 'normal', '2026-01-05T10:00:00.000Z'],
      ['Older nice-to-have', 'low', '2026-01-03T10:00:00.000Z'],
      ['Newer top wish', 'high', '2026-01-04T10:00:00.000Z']
    ] as const;

    for (const [title, priority, createdAt] of wishes) {
      await createWishlistItem(
        env.DB,
        member.id,
        member.wishlistId,
        itemInput({ title, priority })
      );
      await env.DB.prepare(`UPDATE items SET created_at = ?1 WHERE title = ?2`)
        .bind(createdAt, title)
        .run();
    }

    const view = await listFamilyWishlists(env.DB, member.id);
    expect(view[0]?.items.map((item) => item.title)).toEqual([
      'Newer top wish',
      'Older top wish',
      'Newer ordinary wish',
      'Older ordinary wish',
      'Newer nice-to-have',
      'Older nice-to-have'
    ]);

    const { results: queryPlan } = await env.DB.prepare(
      `EXPLAIN QUERY PLAN
       SELECT id
       FROM items
       WHERE wishlist_id = ?1
       ORDER BY
         CASE priority
           WHEN 'high' THEN 0
           WHEN 'normal' THEN 1
           ELSE 2
         END,
         created_at DESC,
         id DESC`
    )
      .bind(member.wishlistId)
      .all<{ detail: string }>();
    const planDetails = queryPlan.map((step) => step.detail).join('\n');

    expect(planDetails).toContain('items_wishlist_priority_created_idx');
    expect(planDetails).not.toContain('USE TEMP B-TREE');
  });

  it('hides claim and purchase data from the wishlist owner at the query boundary', async () => {
    const owner = await createMember('owner@example.com');
    const giver = await createMember('giver@example.com');
    await createWishlistItem(env.DB, owner.id, owner.wishlistId, itemInput({ title: 'Surprise' }));

    const giverView = await listFamilyWishlists(env.DB, giver.id);
    const itemId = giverView.find((wishlist) => wishlist.owner.id === owner.id)?.items[0]?.id;
    expect(itemId).toBeTruthy();

    await claimWishlistItem(env.DB, giver.id, itemId!);
    await setOwnClaimState(env.DB, giver.id, itemId!, 'purchased');

    const ownerView = await listFamilyWishlists(env.DB, owner.id);
    const ownerItem = ownerView[0]?.items[0];
    expect(ownerItem).toMatchObject({ title: 'Surprise', claimVisibility: 'hidden' });
    expect(ownerItem).not.toHaveProperty('claim');
    expect(JSON.stringify(ownerItem)).not.toContain('purchased');
    expect(JSON.stringify(ownerItem)).not.toContain(giver.id);

    const visibleToGiver = await listFamilyWishlists(env.DB, giver.id);
    const claimedItem = visibleToGiver.find((wishlist) => wishlist.owner.id === owner.id)?.items[0];
    expect(claimedItem).toMatchObject({
      claimVisibility: 'visible',
      claim: {
        state: 'purchased',
        claimedByMemberId: giver.id,
        claimedByDisplayName: 'giver',
        isClaimedByViewer: true
      }
    });
    await setOwnClaimState(env.DB, giver.id, itemId!, 'claimed');
    const restored = (await listFamilyWishlists(env.DB, giver.id)).find(
      (list) => list.owner.id === owner.id
    )?.items[0];
    expect(restored).toMatchObject({ claim: { state: 'claimed', claimedByMemberId: giver.id } });
    expect((await listFamilyWishlists(env.DB, owner.id))[0]?.items[0]).not.toHaveProperty('claim');
  });

  it('prevents owners, competing gift-givers and non-claimants changing a claim', async () => {
    const owner = await createMember('owner@example.com');
    const firstGiver = await createMember('first@example.com');
    const secondGiver = await createMember('second@example.com');
    await createWishlistItem(env.DB, owner.id, owner.wishlistId, itemInput());
    const itemId = (await listFamilyWishlists(env.DB, firstGiver.id)).find(
      (wishlist) => wishlist.owner.id === owner.id
    )?.items[0]?.id;
    expect(itemId).toBeTruthy();

    await expect(claimWishlistItem(env.DB, owner.id, itemId!)).rejects.toThrow('own wishlist');
    await claimWishlistItem(env.DB, firstGiver.id, itemId!);
    await expect(claimWishlistItem(env.DB, secondGiver.id, itemId!)).rejects.toThrow('already');
    await expect(setOwnClaimState(env.DB, secondGiver.id, itemId!, 'purchased')).rejects.toThrow(
      'person getting this gift'
    );
    await expect(setOwnClaimState(env.DB, secondGiver.id, itemId!, 'claimed')).rejects.toThrow(
      'person getting this gift'
    );
    await expect(unclaimWishlistItem(env.DB, secondGiver.id, itemId!)).rejects.toThrow(
      'person getting this gift'
    );

    await unclaimWishlistItem(env.DB, firstGiver.id, itemId!);
    await claimWishlistItem(env.DB, secondGiver.id, itemId!);

    const secondView = await listFamilyWishlists(env.DB, secondGiver.id);
    expect(secondView.find((wishlist) => wishlist.owner.id === owner.id)?.items[0]).toMatchObject({
      claim: { claimedByMemberId: secondGiver.id }
    });
  });
});
