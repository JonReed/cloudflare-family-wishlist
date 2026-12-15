import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub, MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { FamilySharing } from '../app/components/family-sharing';
import { cloudflareContext } from '../app/lib/context';
import { changeGuestClaim, consumeGuestClaimBudget } from '../app/lib/db/guest-claims';
import { ensureMemberForEmail } from '../app/lib/db/members';
import {
  createFamilyShareLink,
  createWishlistShareLink,
  getSharedWishlists,
  listActiveFamilyShareLinks,
  listActiveShareLinks,
  listShareableWishlists,
  revokeFamilyShareLink,
  revokeShareLink
} from '../app/lib/db/shared-wishlists';
import {
  claimWishlistItem,
  createWishlistItem,
  listFamilyWishlists,
  setOwnClaimState
} from '../app/lib/db/wishlists';
import SharedWishlistPage from '../app/routes/shared-wishlist';
import { createAppWorker } from '../workers/app';
import { inviteAndProvisionMember } from './family-fixtures';

async function fixture() {
  const admin = await ensureMemberForEmail(env.DB, 'alice@example.com', 'alice@example.com');
  const bob = await inviteAndProvisionMember(env.DB, admin, 'bob@example.com');
  const carol = await inviteAndProvisionMember(env.DB, admin, 'carol@example.com');
  return { admin, bob, carol };
}

describe('family sharing', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM guest_claim_limits'),
      env.DB.prepare('DELETE FROM family_share_links'),
      env.DB.prepare('DELETE FROM wishlist_share_links'),
      env.DB.prepare('DELETE FROM claims'),
      env.DB.prepare('DELETE FROM items'),
      env.DB.prepare('DELETE FROM wishlists'),
      env.DB.prepare('DELETE FROM family_invitations'),
      env.DB.prepare('DELETE FROM members')
    ]);
  });

  it('shares only selected lists, keeps empty lists, and lists a stable address', async () => {
    const { admin, bob, carol } = await fixture();
    const { token, shareLinkId } = await createFamilyShareLink(
      env.DB,
      admin.id,
      [bob.wishlistId, admin.wishlistId, bob.wishlistId],
      '  Uncle   David  '
    );
    const shared = await getSharedWishlists(env.DB, token);
    expect(shared.map((list) => list.id)).toEqual([admin.wishlistId, bob.wishlistId]);
    expect(shared.every((list) => list.items.length === 0)).toBe(true);
    expect(shared.map((list) => list.id)).not.toContain(carol.wishlistId);
    const laterMember = await inviteAndProvisionMember(env.DB, admin, 'later@example.com');
    await createWishlistItem(env.DB, admin.id, bob.wishlistId, {
      title: 'Added after sharing',
      visibility: 'everyone',
      confirmReveal: 'yes',
      notes: '',
      productUrl: '',
      imageUrl: '',
      price: '',
      priority: 'normal'
    });
    const updated = await getSharedWishlists(env.DB, token);
    expect(updated.find((list) => list.id === bob.wishlistId)?.items[0]?.title).toBe(
      'Added after sharing'
    );
    expect(updated.map((list) => list.id)).not.toContain(laterMember.wishlistId);
    const stored = await env.DB.prepare(
      'SELECT name, token_hash FROM family_share_links WHERE id = ?1'
    )
      .bind(shareLinkId)
      .first<{ name: string; token_hash: string }>();
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(stored?.name).toBe('Uncle David');
    expect(stored?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.token_hash).not.toBe(token);
    expect(token).toBe(stored?.token_hash.slice(0, 32));
    expect(JSON.stringify(shared)).not.toContain('Uncle David');
    expect(await listActiveFamilyShareLinks(env.DB, admin.id)).toMatchObject([
      {
        id: shareLinkId,
        name: 'Uncle David',
        token,
        wishlists: [
          { id: admin.wishlistId, ownerDisplayName: 'alice' },
          { id: bob.wishlistId, ownerDisplayName: 'bob' }
        ]
      }
    ]);
  });

  it('shows replacement addresses for older links while their original addresses keep working', async () => {
    const { admin, bob } = await fixture();
    const oldSingleToken = 'A'.repeat(22);
    const oldFamilyToken = 'B'.repeat(22);
    const hash = async (token: string) =>
      [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    const singleHash = await hash(oldSingleToken);
    const familyHash = await hash(oldFamilyToken);
    const singleId = crypto.randomUUID();
    const familyId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO wishlist_share_links
         (id, wishlist_id, name, token_hash, created_by_member_id) VALUES (?1, ?2, ?3, ?4, ?5)`
      ).bind(singleId, bob.wishlistId, 'Old single link', singleHash, admin.id),
      env.DB.prepare(
        `INSERT INTO family_share_links
         (id, name, token_hash, created_by_member_id) VALUES (?1, ?2, ?3, ?4)`
      ).bind(familyId, 'Old family link', familyHash, admin.id),
      env.DB.prepare(
        'INSERT INTO family_share_link_wishlists (share_link_id, wishlist_id) VALUES (?1, ?2)'
      ).bind(familyId, admin.wishlistId)
    ]);

    const listed = await listActiveShareLinks(env.DB, admin.id);
    expect(listed).toHaveLength(2);
    const single = listed.find((link) => link.id === singleId);
    const family = listed.find((link) => link.id === familyId);
    if (!single || !family) throw new Error('Expected both older links.');
    expect(single.token).toBe(singleHash.slice(0, 32));
    expect(family.token).toBe(familyHash.slice(0, 32));
    expect((await getSharedWishlists(env.DB, oldSingleToken)).map((list) => list.id)).toEqual(
      (await getSharedWishlists(env.DB, single.token)).map((list) => list.id)
    );
    expect((await getSharedWishlists(env.DB, oldFamilyToken)).map((list) => list.id)).toEqual(
      (await getSharedWishlists(env.DB, family.token)).map((list) => list.id)
    );

    await consumeGuestClaimBudget(env.DB, oldFamilyToken, 3_600_000);
    await consumeGuestClaimBudget(env.DB, family.token, 3_600_000);
    const budget = await env.DB.prepare('SELECT attempts FROM guest_claim_limits WHERE scope = ?1')
      .bind(`link:${familyHash}`)
      .first<{ attempts: number }>();
    expect(budget?.attempts).toBe(2);

    await createWishlistItem(env.DB, admin.id, admin.wishlistId, {
      title: 'Shared gift',
      notes: '',
      productUrl: '',
      imageUrl: '',
      price: '',
      priority: 'normal'
    });
    const itemId = (await listFamilyWishlists(env.DB, admin.id)).find(
      (list) => list.id === admin.wishlistId
    )?.items[0]?.id;
    if (!itemId) throw new Error('Expected a shared gift.');
    await changeGuestClaim(env.DB, family.token, itemId, 'claim');
    expect((await getSharedWishlists(env.DB, oldFamilyToken))[0].items[0].reservation).toBe(
      'yours'
    );
    await changeGuestClaim(env.DB, oldFamilyToken, itemId, 'bought');
    expect((await getSharedWishlists(env.DB, family.token))[0].items[0].reservation).toBe('bought');

    await revokeShareLink(env.DB, admin.id, familyId);
    await expect(getSharedWishlists(env.DB, oldFamilyToken)).resolves.toEqual([]);
    await expect(getSharedWishlists(env.DB, family.token)).resolves.toEqual([]);
  });

  it('publishes availability without private claim details and returns pictures only for selected lists', async () => {
    const { admin, bob, carol } = await fixture();
    for (const member of [admin, bob, carol]) {
      await createWishlistItem(env.DB, admin.id, member.wishlistId, {
        title: `Gift for ${member.displayName}`,
        visibility: 'everyone',
        confirmReveal: 'yes',
        notes: 'Green please',
        productUrl: 'https://example.com/gift',
        imageUrl: 'https://cdn.example.com/gift.webp',
        price: '24.50',
        priority: 'high'
      });
    }
    const lists = await listFamilyWishlists(env.DB, bob.id);
    const aliceItem = lists.find((list) => list.id === admin.wishlistId)?.items[0];
    const bobItem = lists.find((list) => list.id === bob.wishlistId)?.items[0];
    const carolItem = lists.find((list) => list.id === carol.wishlistId)?.items[0];
    if (!aliceItem || !bobItem || !carolItem) throw new Error('Missing fixture items');
    await claimWishlistItem(env.DB, bob.id, aliceItem.id);
    await setOwnClaimState(env.DB, bob.id, aliceItem.id, 'purchased');
    const { token } = await createFamilyShareLink(
      env.DB,
      admin.id,
      [admin.wishlistId, bob.wishlistId],
      'Private reminder'
    );
    const shared = await getSharedWishlists(env.DB, token);
    expect(shared[0]?.items[0]).toMatchObject({
      title: 'Gift for alice',
      notes: 'Green please',
      priceAmountMinor: 2450
    });
    expect(shared.flatMap((list) => list.items).map((item) => item.imageUrl)).toEqual([
      'https://cdn.example.com/gift.webp',
      'https://cdn.example.com/gift.webp'
    ]);
    expect(shared.flatMap((list) => list.items).map((item) => item.id)).not.toContain(carolItem.id);
    const loaderData = { wishlists: shared, token };
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/shared/${token}`]}>
        <SharedWishlistPage
          loaderData={loaderData}
          params={{ token }}
          matches={[
            {
              id: 'root',
              params: {},
              pathname: '/',
              loaderData: { cspNonce: 'test', isPublicShare: true },
              handle: undefined
            },
            {
              id: 'routes/shared-wishlist',
              params: { token },
              pathname: `/shared/${token}`,
              loaderData,
              handle: undefined
            }
          ]}
        />
      </MemoryRouter>
    );
    for (const privateValue of [
      'purchased',
      'claimed_by_member_id',
      bob.id,
      'Private reminder',
      'Gift for carol'
    ]) {
      expect(JSON.stringify(shared)).not.toContain(privateValue);
      expect(html).not.toContain(privateValue);
    }
    expect(html).toContain('src="https://cdn.example.com/gift.webp"');
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).not.toContain('/image/');
    expect(html).toContain('alice’s wishlist');
    expect(html).toContain('bob’s wishlist');
    expect(html).toContain(
      '<div class="parcel-hero family-board"><nav aria-label="Shared wishlists" class="family-tags">'
    );
    expect(html).toContain(`href="/shared/${token}#wishlist-${admin.wishlistId}"`);
    expect(html).toContain(`href="/shared/${token}#wishlist-${bob.wishlistId}"`);
    expect(html).toContain('src="/shared-assets/tag-string-hanging.png"');
    expect(html).not.toContain('href="/?list=');
    expect(shared[0]?.items[0]?.reservation).toBe('reserved');
    expect(shared[1]?.items[0]?.reservation).toBe('available');
    expect(html).toContain('wish-row-reserved');
    expect(html).toMatch(
      /<span class="wish-gift-label"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Reserved<\/span>/
    );
    expect(html).not.toContain('wish-row-bought');
    expect(html).not.toContain('You’ve bought this');
    expect(html).toContain('I’ll get this');
    expect(html).toContain('method="post"');
  });

  it('rejects invalid or stale selections without persisting a partial link', async () => {
    const { admin } = await fixture();
    for (const ids of [
      [],
      ['invalid'],
      [admin.wishlistId, crypto.randomUUID()],
      Array.from({ length: 51 }, () => admin.wishlistId)
    ]) {
      await expect(createFamilyShareLink(env.DB, admin.id, ids, 'Friends')).rejects.toThrow();
    }
    for (const name of ['', 'x'.repeat(81)]) {
      await expect(
        createFamilyShareLink(env.DB, admin.id, [admin.wishlistId], name)
      ).rejects.toThrow();
    }
    expect(await listActiveFamilyShareLinks(env.DB, admin.id)).toEqual([]);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS count FROM family_share_link_wishlists').first()
    ).toEqual({ count: 0 });
  });

  it('lets active members manage all links while denying disabled members', async () => {
    const { admin, bob, carol } = await fixture();
    const created = await createFamilyShareLink(env.DB, bob.id, [carol.wishlistId], 'Grandad');
    await expect(listShareableWishlists(env.DB, bob.id)).resolves.toHaveLength(3);
    await expect(listActiveShareLinks(env.DB, bob.id)).resolves.toHaveLength(1);
    await env.DB.prepare('UPDATE members SET disabled_at = ?1 WHERE id = ?2')
      .bind(new Date().toISOString(), bob.id)
      .run();
    await expect(
      createFamilyShareLink(env.DB, bob.id, [carol.wishlistId], 'Friends')
    ).rejects.toThrow();
    await expect(listActiveShareLinks(env.DB, bob.id)).resolves.toEqual([]);
    await expect(listShareableWishlists(env.DB, bob.id)).resolves.toEqual([]);
    await revokeShareLink(env.DB, bob.id, created.shareLinkId);
    await expect(getSharedWishlists(env.DB, created.token)).resolves.toHaveLength(1);
    await revokeShareLink(env.DB, admin.id, created.shareLinkId);
    await expect(getSharedWishlists(env.DB, created.token)).resolves.toEqual([]);
  });

  it.each([9, 10, 11])('shows the right creation controls with %i active links', (count) => {
    const wishlist = { id: 'list', ownerDisplayName: 'Alex' };
    const links = Array.from({ length: count }, (_, index) => ({
      id: String(index),
      name: `Relative ${index}`,
      shareUrl: `https://wishlist.example/shared/${index}`,
      createdAt: '2026-01-01T00:00:00Z',
      createdByDisplayName: 'Alex',
      wishlists: [wishlist]
    }));
    const Routes = createRoutesStub([
      { path: '/family', Component: () => <FamilySharing links={links} wishlists={[wishlist]} /> }
    ]);
    const html = renderToStaticMarkup(<Routes initialEntries={['/family']} />);
    expect(html).toContain(
      'can see wishes set to <strong>Everyone</strong> on the lists you choose'
    );
    expect(html).toContain('up to 10 active sharing links');
    expect(html.includes('Create sharing link')).toBe(count < 10);
    expect(html.includes(`Your family has ${count} active sharing links`)).toBe(count >= 10);
    expect(html).toContain('Stop sharing this link');
  });

  it('atomically caps mixed single-list and group creation at ten household links', async () => {
    const { admin, bob } = await fixture();
    const attempts = await Promise.allSettled(
      Array.from({ length: 13 }, (_, index) =>
        index % 2
          ? createWishlistShareLink(env.DB, bob.id, bob.wishlistId, `Friend ${index}`)
          : createFamilyShareLink(
              env.DB,
              admin.id,
              [admin.wishlistId, bob.wishlistId],
              `Group ${index}`
            )
      )
    );
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(10);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(3);
    const links = await listActiveShareLinks(env.DB, bob.id);
    expect(links).toHaveLength(10);
    const first = links[0];
    if (!first) throw new Error('Missing link');
    await revokeShareLink(env.DB, bob.id, first.id);
    await createFamilyShareLink(env.DB, bob.id, [bob.wishlistId], 'Replacement');
    await expect(listActiveShareLinks(env.DB, admin.id)).resolves.toHaveLength(10);
  });

  it('shows legacy and new links together with exactly their currently visible lists', async () => {
    const { admin, bob } = await fixture();
    const oldToken = await createWishlistShareLink(env.DB, admin.id, bob.wishlistId, 'Old friend');
    const group = await createFamilyShareLink(
      env.DB,
      bob.id,
      [admin.wishlistId, bob.wishlistId],
      'Relatives'
    );
    const links = await listActiveShareLinks(env.DB, bob.id);
    expect(links.map((link) => link.name).sort()).toEqual(['Old friend', 'Relatives']);
    expect(links.find((link) => link.name === 'Old friend')?.wishlists).toEqual([
      { id: bob.wishlistId, ownerDisplayName: 'bob' }
    ]);
    await env.DB.prepare('UPDATE members SET disabled_at = ?1 WHERE id = ?2')
      .bind(new Date().toISOString(), bob.id)
      .run();
    const visible = await listActiveShareLinks(env.DB, admin.id);
    expect(visible.find((link) => link.name === 'Old friend')?.wishlists).toEqual([]);
    expect(visible.find((link) => link.name === 'Relatives')?.wishlists).toEqual([
      { id: admin.wishlistId, ownerDisplayName: 'alice' }
    ]);
    const oldLink = visible.find((link) => link.name === 'Old friend');
    if (!oldLink) throw new Error('Missing legacy link');
    await revokeShareLink(env.DB, admin.id, oldLink.id);
    await expect(getSharedWishlists(env.DB, oldToken)).resolves.toEqual([]);
    await expect(getSharedWishlists(env.DB, group.token)).resolves.toHaveLength(1);
  });

  it('keeps more than ten older links usable and manageable until the household frees space', async () => {
    const { admin, bob, carol } = await fixture();
    const wishlistIds = [admin.wishlistId, bob.wishlistId, carol.wishlistId];
    const olderLinks: { id: string; token: string }[] = [];
    // Before consolidation, each wishlist could have five links independently.
    for (let index = 0; index < 11; index++) {
      const id = crypto.randomUUID();
      const token = String(index).padStart(22, 'A');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const hash = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      await env.DB.prepare(
        `INSERT INTO wishlist_share_links
        (id, wishlist_id, name, token_hash, created_by_member_id)
        VALUES (?1, ?2, ?3, ?4, ?5)`
      )
        .bind(id, wishlistIds[index % wishlistIds.length], `Older ${index}`, hash, admin.id)
        .run();
      olderLinks.push({ id, token });
    }
    await expect(listActiveShareLinks(env.DB, bob.id)).resolves.toHaveLength(11);
    for (const link of olderLinks)
      await expect(getSharedWishlists(env.DB, link.token)).resolves.toHaveLength(1);
    await expect(
      createFamilyShareLink(env.DB, bob.id, [bob.wishlistId], 'New link')
    ).rejects.toThrow();
    const first = olderLinks[0];
    const second = olderLinks[1];
    if (!first || !second) throw new Error('Missing older links');
    await revokeShareLink(env.DB, bob.id, first.id);
    await expect(
      createFamilyShareLink(env.DB, bob.id, [bob.wishlistId], 'New link')
    ).rejects.toThrow();
    await revokeShareLink(env.DB, bob.id, second.id);
    await createFamilyShareLink(env.DB, bob.id, [bob.wishlistId], 'New link');
    await expect(listActiveShareLinks(env.DB, admin.id)).resolves.toHaveLength(10);
    await expect(getSharedWishlists(env.DB, first.token)).resolves.toEqual([]);
    for (const link of olderLinks.slice(2))
      await expect(getSharedWishlists(env.DB, link.token)).resolves.toHaveLength(1);
  });

  it('revokes a whole group while other links remain usable through the Worker', async () => {
    const { admin, bob } = await fixture();
    await createWishlistItem(env.DB, admin.id, bob.wishlistId, {
      title: 'A picture gift',
      visibility: 'everyone',
      confirmReveal: 'yes',
      notes: '',
      productUrl: '',
      imageUrl: 'https://cdn.example.com/gift.webp',
      price: '',
      priority: 'normal'
    });
    const item = (await listFamilyWishlists(env.DB, admin.id)).find(
      (list) => list.id === bob.wishlistId
    )?.items[0];
    if (!item) throw new Error('Missing picture item');
    const first = await createFamilyShareLink(
      env.DB,
      admin.id,
      [admin.wishlistId, bob.wishlistId],
      'Grandad'
    );
    const second = await createFamilyShareLink(env.DB, admin.id, [bob.wishlistId], 'Neighbour');
    const singleToken = await createWishlistShareLink(env.DB, admin.id, admin.wishlistId, 'Friend');
    const worker = createAppWorker(async (request, context) => {
      const { env: runtimeEnv } = context.get(cloudflareContext);
      const lists = await getSharedWishlists(
        runtimeEnv.DB,
        new URL(request.url).pathname.split('/')[2]
      );
      return lists.length ? Response.json(lists) : new Response('Not found', { status: 404 });
    });
    const fetch = worker.fetch;
    if (!fetch) throw new Error('Missing Worker handler');
    const request = new Request(`https://wishlist.example/shared/${first.token}`) as Parameters<
      typeof fetch
    >[0];
    expect((await fetch(request, env, createExecutionContext())).status).toBe(200);
    await revokeFamilyShareLink(env.DB, admin.id, first.shareLinkId);
    await revokeFamilyShareLink(env.DB, admin.id, first.shareLinkId);
    expect((await fetch(request, env, createExecutionContext())).status).toBe(404);
    await expect(getSharedWishlists(env.DB, second.token)).resolves.toHaveLength(1);
    await expect(getSharedWishlists(env.DB, singleToken)).resolves.toHaveLength(1);
    expect(await listActiveFamilyShareLinks(env.DB, admin.id)).toHaveLength(1);
    expect(
      await env.DB.prepare(
        'SELECT COUNT(*) AS count FROM family_share_link_wishlists WHERE share_link_id = ?1'
      )
        .bind(first.shareLinkId)
        .first()
    ).toEqual({ count: 0 });
  });
});
