import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  FamilyMemberInputError,
  activateFamilyInvitation,
  beginFamilyInvitation,
  cancelPendingFamilyInvitation,
  completeFamilyMemberRemoval,
  getFamilyInvitationForRepair,
  listFamilyPeople,
  markFamilyInvitationForCleanup,
  prepareFamilyMemberRemoval,
  prepareWaitingEmailCorrection
} from '../app/lib/db/family-members';
import { ensureMemberForEmail } from '../app/lib/db/members';
import {
  createWishlistItem,
  claimWishlistItem,
  getWishlistPage,
  listFamilyWishlists,
  setOwnClaimState
} from '../app/lib/db/wishlists';
import { inviteAndProvisionMember } from './family-fixtures';

async function removedMemberFixture() {
  const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
  const member = await inviteAndProvisionMember(env.DB, admin, 'returning@example.com');
  const original = await env.DB.prepare(
    'SELECT id, access_policy_id FROM family_invitations WHERE email = ?1'
  )
    .bind(member.email)
    .first<{ id: string; access_policy_id: string }>();
  if (!original) throw new Error('Expected original invitation');
  await prepareFamilyMemberRemoval(env.DB, admin.id, member.id);
  await completeFamilyMemberRemoval(env.DB, member.id);
  return { admin, member, original };
}

async function waitingFixture() {
  const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
  const invitation = await beginFamilyInvitation(env.DB, admin.id, {
    email: 'wrong@example.com',
    displayName: 'Taylor'
  });
  const policyId = crypto.randomUUID();
  await activateFamilyInvitation(env.DB, invitation.id, policyId);
  const list = (await listFamilyWishlists(env.DB, admin.id)).find(
    (row) => row.owner.displayName === 'Taylor'
  );
  if (!list) throw new Error('Missing waiting wishlist');
  const correct = (email: string) =>
    prepareWaitingEmailCorrection(env.DB, admin.id, invitation.id, email);
  return { admin, invitation, policyId, list, correct };
}

describe('family member administration', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM product_lookup_limits'),
      env.DB.prepare('DELETE FROM claims'),
      env.DB.prepare('DELETE FROM items'),
      env.DB.prepare('DELETE FROM wishlists'),
      env.DB.prepare('DELETE FROM family_invitations'),
      env.DB.prepare('DELETE FROM members')
    ]);
  });

  it.each([
    [{ displayName: null, email: 'person@example.com' }, 'name your family knows'],
    [{ displayName: '', email: 'person@example.com' }, 'name your family knows'],
    [{ displayName: 'x'.repeat(81), email: 'person@example.com' }, '80 characters'],
    [{ displayName: 'Person', email: null }, 'email address'],
    [{ displayName: 'Person', email: 'not-an-email' }, 'complete email address'],
    [{ displayName: 'Person', email: `${'a'.repeat(245)}@example.com` }, 'complete email address']
  ])('rejects invalid invitation input: %o', async (input, message) => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');

    await expect(beginFamilyInvitation(env.DB, admin.id, input)).rejects.toThrow(message);
  });

  it('allows only an admin to prepare an invitation', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const member = await inviteAndProvisionMember(env.DB, admin, 'member@example.com');

    await expect(
      beginFamilyInvitation(env.DB, member.id, {
        displayName: 'Another person',
        email: 'another@example.com'
      })
    ).rejects.toThrow('family organiser');
  });

  it('shows an invited person as waiting until their first login', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Jamie Reed',
      email: 'Jamie@example.com'
    });
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());

    const beforeLogin = await listFamilyWishlists(env.DB, admin.id);
    const invitedList = beforeLogin.find((list) => list.owner.displayName === 'Jamie Reed');
    expect(invitedList).toBeDefined();
    if (!invitedList) throw new Error('Invitation should create a wishlist');
    await createWishlistItem(env.DB, admin.id, invitedList.id, {
      title: 'A warm scarf',
      visibility: 'everyone',
      confirmReveal: 'yes',
      notes: '',
      productUrl: '',
      imageUrl: '',
      price: '',
      priority: 'high'
    });
    const item = (await listFamilyWishlists(env.DB, admin.id)).find(
      (list) => list.id === invitedList.id
    )?.items[0];
    if (!item) throw new Error('Wish should exist before login');
    await claimWishlistItem(env.DB, admin.id, item.id);

    expect(await listFamilyPeople(env.DB)).toEqual([
      expect.objectContaining({
        status: 'joined',
        email: 'admin@example.com',
        role: 'admin'
      }),
      expect.objectContaining({
        status: 'waiting',
        email: 'jamie@example.com',
        displayName: 'Jamie Reed'
      })
    ]);

    const joined = await ensureMemberForEmail(env.DB, 'JAMIE@example.com');
    expect(joined.wishlistId).toBe(invitedList.id);
    const ownList = (await listFamilyWishlists(env.DB, joined.id)).find(
      (list) => list.id === invitedList.id
    );
    expect(ownList?.items[0]).toMatchObject({ title: 'A warm scarf', claimVisibility: 'hidden' });
    expect(ownList?.items[0]).not.toHaveProperty('claim');

    expect(joined).toMatchObject({
      email: 'jamie@example.com',
      displayName: 'Jamie Reed',
      role: 'member'
    });
    expect(await listFamilyPeople(env.DB)).toEqual([
      expect.objectContaining({ status: 'joined', email: 'admin@example.com', role: 'admin' }),
      expect.objectContaining({
        status: 'joined',
        email: 'jamie@example.com',
        displayName: 'Jamie Reed',
        role: 'member'
      })
    ]);
  });

  it('refreshes the same avatar on Manage and Home after a waiting email is corrected', async () => {
    const { admin, list, correct } = await waitingFixture();
    const previous = '2024-01-01T00:00:00.000Z';
    await env.DB.prepare('UPDATE members SET updated_at = ?1 WHERE id = ?2')
      .bind(previous, list.owner.id)
      .run();
    const version = async () =>
      (await getWishlistPage(env.DB, admin, list.id)).activeWishlist?.owner.avatarVersion;
    expect(await version()).toBe(previous);
    const correction = await correct('right@example.com');
    await activateFamilyInvitation(env.DB, correction.id, crypto.randomUUID());
    const refreshed = await version();
    expect(refreshed).toEqual(expect.any(String));
    expect(refreshed).not.toBe(previous);
    expect(await listFamilyPeople(env.DB)).toContainEqual(
      expect.objectContaining({
        status: 'waiting',
        memberId: list.owner.id,
        avatarVersion: refreshed
      })
    );
  });

  it('corrects an unclaimed invitation without moving its list, wishes or buying plans', async () => {
    const { admin, invitation, list, policyId, correct } = await waitingFixture();
    await createWishlistItem(env.DB, admin.id, list.id, {
      title: 'A warm scarf',
      visibility: 'everyone',
      confirmReveal: 'yes',
      notes: '',
      productUrl: '',
      imageUrl: '',
      price: '',
      priority: 'high'
    });
    const wish = (await listFamilyWishlists(env.DB, admin.id)).find((l) => l.id === list.id)
      ?.items[0];
    if (!wish) throw new Error('Missing wish');
    await claimWishlistItem(env.DB, admin.id, wish.id);
    const correction = await correct('  Right@Example.COM ');
    expect(correction).toMatchObject({ email: 'right@example.com', accessPolicyId: policyId });
    expect(correction.id).not.toBe(invitation.id);
    await expect(ensureMemberForEmail(env.DB, invitation.email)).rejects.toThrow(
      'completed family invitation'
    );
    await expect(ensureMemberForEmail(env.DB, correction.email)).rejects.toThrow(
      'no longer has access'
    );
    await expect(activateFamilyInvitation(env.DB, invitation.id, policyId)).rejects.toThrow(
      'could not be completed'
    );
    await activateFamilyInvitation(env.DB, correction.id, crypto.randomUUID());
    await expect(
      prepareFamilyMemberRemoval(env.DB, admin.id, list.owner.id, invitation.id)
    ).rejects.toThrow('cannot be removed');
    await expect(correct('late@example.com')).rejects.toThrow('invitation has changed');
    const member = await ensureMemberForEmail(env.DB, correction.email);
    expect(member).toMatchObject({ id: list.owner.id, wishlistId: list.id, displayName: 'Taylor' });
    expect(
      (await listFamilyWishlists(env.DB, member.id)).find((l) => l.id === list.id)?.items[0]
    ).toMatchObject({ id: wish.id, claimVisibility: 'hidden' });
    expect(
      await env.DB.prepare('SELECT claimed_by_member_id FROM claims WHERE item_id=?1')
        .bind(wish.id)
        .first()
    ).toEqual({ claimed_by_member_id: admin.id });
    await expect(ensureMemberForEmail(env.DB, invitation.email)).rejects.toThrow(
      'completed family invitation'
    );
  });

  it('blocks corrections by ordinary members, duplicate identities and first-login races', async () => {
    const { admin, invitation, correct } = await waitingFixture();
    const other = await inviteAndProvisionMember(env.DB, admin, 'other@example.com', 'Taylor');
    await expect(
      prepareWaitingEmailCorrection(env.DB, other.id, invitation.id, 'new@example.com')
    ).rejects.toThrow(FamilyMemberInputError);
    await expect(correct('WRONG@example.com')).rejects.toThrow('different');
    await expect(correct('invalid')).rejects.toThrow('complete');
    await beginFamilyInvitation(env.DB, admin.id, {
      email: 'pending@example.com',
      displayName: 'Taylor'
    });
    for (const address of ['ADMIN@example.com', other.email, 'pending@example.com']) {
      await expect(correct(address)).rejects.toThrow('already');
    }
    await prepareFamilyMemberRemoval(env.DB, admin.id, other.id);
    await completeFamilyMemberRemoval(env.DB, other.id);
    await expect(correct(other.email)).rejects.toThrow('already');
    await ensureMemberForEmail(env.DB, invitation.email);
    await expect(correct('new@example.com')).rejects.toThrow('invitation has changed');
    expect(
      (await listFamilyPeople(env.DB)).find((person) => person.email === invitation.email)?.status
    ).toBe('joined');
  });

  it('accepts exactly one concurrent correction and blocks the old address', async () => {
    const { invitation, correct } = await waitingFixture();
    const results = await Promise.allSettled([correct('a@example.com'), correct('b@example.com')]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(
      (await listFamilyPeople(env.DB)).filter((person) => person.status === 'attention')
    ).toHaveLength(1);
    await expect(ensureMemberForEmail(env.DB, invitation.email)).rejects.toThrow(
      'completed family invitation'
    );
  });

  it('cannot pass an account to another address while its owner is signing in', async () => {
    const { invitation, correct } = await waitingFixture();
    const results = await Promise.allSettled([
      ensureMemberForEmail(env.DB, invitation.email),
      correct('changed@example.com')
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    if (results[1].status === 'fulfilled') {
      await activateFamilyInvitation(env.DB, results[1].value.id, crypto.randomUUID());
      expect(
        (await listFamilyPeople(env.DB)).find((p) => p.email === 'changed@example.com')?.status
      ).toBe('waiting');
    } else {
      expect(
        (await listFamilyPeople(env.DB)).find((p) => p.email === invitation.email)?.status
      ).toBe('joined');
    }
  });

  it('rolls back the invitation if changing the waiting member fails', async () => {
    const { invitation, correct } = await waitingFixture();
    await env.DB.prepare(
      "CREATE TRIGGER fail_correction BEFORE UPDATE OF email ON members BEGIN SELECT RAISE(ABORT, 'test failure'); END"
    ).run();
    try {
      await expect(correct('address@example.com')).rejects.toThrow('test failure');
    } finally {
      await env.DB.prepare('DROP TRIGGER fail_correction').run();
    }
    expect(await listFamilyPeople(env.DB)).toContainEqual(
      expect.objectContaining({ id: invitation.id, status: 'waiting', email: invitation.email })
    );
  });

  it('reuses the pre-created wishlist during concurrent first logins', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'older@example.com',
      displayName: 'Older relative'
    });
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());
    const members = await Promise.all(
      Array.from({ length: 4 }, () => ensureMemberForEmail(env.DB, invitation.email))
    );
    expect(new Set(members.map((member) => member.id)).size).toBe(1);
    expect(new Set(members.map((member) => member.wishlistId)).size).toBe(1);
    expect(await env.DB.prepare('SELECT count(*) AS total FROM wishlists').first()).toEqual({
      total: 2
    });
  });

  it('rolls back activation if wishlist creation fails', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'older@example.com',
      displayName: 'Older relative'
    });
    await env.DB.prepare(
      "CREATE TRIGGER fail_wishlist BEFORE INSERT ON wishlists BEGIN SELECT RAISE(ABORT, 'test failure'); END"
    ).run();
    try {
      await expect(
        activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID())
      ).rejects.toThrow();
      expect(
        await env.DB.prepare(
          'SELECT status, access_policy_id FROM family_invitations WHERE id = ?1'
        )
          .bind(invitation.id)
          .first()
      ).toEqual({ status: 'pending', access_policy_id: null });
      expect(
        await env.DB.prepare('SELECT id FROM members WHERE email = ?1')
          .bind(invitation.email)
          .first()
      ).toBeNull();
    } finally {
      await env.DB.prepare('DROP TRIGGER fail_wishlist').run();
    }
  });

  it('can remove access before the first login without losing the wishlist', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'older@example.com',
      displayName: 'Older relative'
    });
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());
    const waiting = (await listFamilyPeople(env.DB)).find((person) => person.status === 'waiting');
    if (waiting?.status !== 'waiting' || !waiting.memberId)
      throw new Error('Expected waiting member');
    await prepareFamilyMemberRemoval(env.DB, admin.id, waiting.memberId);
    await expect(ensureMemberForEmail(env.DB, invitation.email)).rejects.toThrow(
      'no longer has access'
    );
    expect(
      await env.DB.prepare('SELECT id FROM wishlists WHERE owner_member_id = ?1')
        .bind(waiting.memberId)
        .first()
    ).not.toBeNull();
  });

  it('rejects emails that already belong to a member or invitation', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    await inviteAndProvisionMember(env.DB, admin, 'joined@example.com');

    await expect(
      beginFamilyInvitation(env.DB, admin.id, {
        displayName: 'Already joined',
        email: 'JOINED@example.com'
      })
    ).rejects.toThrow('already part');

    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Waiting person',
      email: 'waiting@example.com'
    });
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());

    await expect(
      beginFamilyInvitation(env.DB, admin.id, {
        displayName: 'Same person again',
        email: 'WAITING@example.com'
      })
    ).rejects.toThrow('already part');
  });

  it('rechecks the admin role and uniqueness when beginning', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const member = await inviteAndProvisionMember(env.DB, admin, 'member@example.com');

    await expect(
      beginFamilyInvitation(env.DB, member.id, {
        displayName: 'Future member',
        email: 'future@example.com'
      })
    ).rejects.toThrow('family organiser');

    await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Future member',
      email: 'future@example.com'
    });
    await expect(
      beginFamilyInvitation(env.DB, admin.id, {
        displayName: 'Future member',
        email: 'future@example.com'
      })
    ).rejects.toThrow('already part');
  });

  it('does not admit a pending or cleanup-required invitation', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const pending = await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Pending person',
      email: 'pending@example.com'
    });

    await expect(ensureMemberForEmail(env.DB, pending.email)).rejects.toThrow(
      'completed family invitation'
    );

    await markFamilyInvitationForCleanup(env.DB, pending.id, crypto.randomUUID());
    await expect(ensureMemberForEmail(env.DB, pending.email)).rejects.toThrow(
      'completed family invitation'
    );
    expect(await listFamilyPeople(env.DB)).toEqual([
      expect.objectContaining({ status: 'joined', id: admin.id }),
      expect.objectContaining({ status: 'attention', id: pending.id })
    ]);
  });

  it('can cancel a pending invitation without admitting it', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const pending = await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Retry person',
      email: 'retry@example.com'
    });

    await cancelPendingFamilyInvitation(env.DB, pending.id);
    await expect(
      beginFamilyInvitation(env.DB, admin.id, {
        displayName: 'Retry person',
        email: 'retry@example.com'
      })
    ).resolves.toMatchObject({ email: 'retry@example.com' });
  });

  it('exposes interrupted invitations for organiser reconciliation', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const pending = await beginFamilyInvitation(env.DB, admin.id, {
      displayName: 'Retry person',
      email: 'retry@example.com'
    });

    await expect(listFamilyPeople(env.DB)).resolves.toContainEqual(
      expect.objectContaining({ status: 'attention', id: pending.id })
    );
    await expect(getFamilyInvitationForRepair(env.DB, admin.id, pending.id)).resolves.toMatchObject(
      {
        email: 'retry@example.com',
        accessPolicyId: null
      }
    );
    await activateFamilyInvitation(env.DB, pending.id, crypto.randomUUID());
    await expect(listFamilyPeople(env.DB)).resolves.toContainEqual(
      expect.objectContaining({ status: 'waiting', id: pending.id })
    );
  });

  it('disables a member before Access cleanup and preserves their wishlist', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const member = await inviteAndProvisionMember(env.DB, admin, 'member@example.com');
    const removal = await prepareFamilyMemberRemoval(env.DB, admin.id, member.id);

    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
    await expect(listFamilyPeople(env.DB)).resolves.toContainEqual(
      expect.objectContaining({ status: 'removing', id: member.id })
    );
    await expect(
      env.DB.prepare('SELECT id FROM wishlists WHERE owner_member_id = ?1').bind(member.id).first()
    ).resolves.not.toBeNull();

    await expect(prepareFamilyMemberRemoval(env.DB, admin.id, member.id)).resolves.toEqual(removal);

    await completeFamilyMemberRemoval(env.DB, removal.memberId);
    await expect(listFamilyPeople(env.DB)).resolves.not.toContainEqual(
      expect.objectContaining({ id: member.id })
    );
  });

  it.each([false, true])(
    're-adds a removed member while preserving their wishlist and sign-in history (signed in: %s)',
    async (signedIn) => {
      const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
      const original = await beginFamilyInvitation(env.DB, admin.id, {
        email: 'returning@example.com',
        displayName: 'Returning relative'
      });
      await activateFamilyInvitation(env.DB, original.id, crypto.randomUUID());
      if (signedIn) await ensureMemberForEmail(env.DB, original.email);
      const before = await env.DB.prepare(
        `SELECT members.id, first_signed_in_at, wishlists.id AS wishlist_id
         FROM members INNER JOIN wishlists ON wishlists.owner_member_id = members.id
         WHERE members.email = ?1`
      )
        .bind(original.email)
        .first<{ id: string; first_signed_in_at: string | null; wishlist_id: string }>();
      if (!before) throw new Error('Expected invited member and wishlist');
      await createWishlistItem(env.DB, admin.id, before.wishlist_id, {
        title: 'A warm scarf',
        visibility: 'everyone',
        confirmReveal: 'yes',
        notes: '',
        productUrl: '',
        imageUrl: '',
        price: '',
        priority: 'high'
      });
      const item = (await listFamilyWishlists(env.DB, admin.id)).find(
        (list) => list.id === before.wishlist_id
      )?.items[0];
      if (!item) throw new Error('Expected wish');
      await claimWishlistItem(env.DB, admin.id, item.id);
      await setOwnClaimState(env.DB, admin.id, item.id, 'purchased');
      const claimsBefore = await env.DB.prepare('SELECT * FROM claims').all();

      await prepareFamilyMemberRemoval(env.DB, admin.id, before.id);
      await completeFamilyMemberRemoval(env.DB, before.id);
      const invitation = await beginFamilyInvitation(env.DB, admin.id, {
        email: ' RETURNING@example.com ',
        displayName: 'Welcome back'
      });
      expect(invitation.id).not.toBe(original.id);
      await expect(ensureMemberForEmail(env.DB, original.email)).rejects.toThrow(
        'no longer has access'
      );
      await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());

      expect(
        await env.DB.prepare('SELECT first_signed_in_at, disabled_at FROM members WHERE id = ?1')
          .bind(before.id)
          .first()
      ).toEqual({ first_signed_in_at: before.first_signed_in_at, disabled_at: null });
      expect(await listFamilyPeople(env.DB)).toContainEqual(
        expect.objectContaining({
          status: signedIn ? 'joined' : 'waiting',
          email: original.email,
          displayName: 'Welcome back'
        })
      );
      const restored = await ensureMemberForEmail(env.DB, original.email);
      expect(restored).toMatchObject({
        id: before.id,
        wishlistId: before.wishlist_id,
        displayName: 'Welcome back',
        role: 'member'
      });
      const ownList = (await listFamilyWishlists(env.DB, restored.id)).find(
        (list) => list.id === before.wishlist_id
      );
      expect(ownList?.items[0]).toMatchObject({ id: item.id, claimVisibility: 'hidden' });
      expect(ownList?.items[0]).not.toHaveProperty('claim');
      expect((await env.DB.prepare('SELECT * FROM claims').all()).results).toEqual(
        claimsBefore.results
      );
      expect(await env.DB.prepare('SELECT count(*) AS total FROM members').first()).toEqual({
        total: 2
      });
      expect(await env.DB.prepare('SELECT count(*) AS total FROM wishlists').first()).toEqual({
        total: 2
      });
    }
  );

  it('requires removal cleanup to finish before re-adding a member', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const member = await inviteAndProvisionMember(env.DB, admin, 'returning@example.com');
    await prepareFamilyMemberRemoval(env.DB, admin.id, member.id);

    await expect(
      beginFamilyInvitation(env.DB, admin.id, { email: member.email, displayName: 'Welcome back' })
    ).rejects.toThrow('already part');
    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
    expect(await listFamilyPeople(env.DB)).toContainEqual(
      expect.objectContaining({ status: 'removing', id: member.id })
    );
  });

  it('does not restore a removed member by repeating their old active invitation', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const member = await inviteAndProvisionMember(env.DB, admin, 'returning@example.com');
    const invitation = await env.DB.prepare(
      'SELECT id, access_policy_id FROM family_invitations WHERE email = ?1'
    )
      .bind(member.email)
      .first<{ id: string; access_policy_id: string }>();
    if (!invitation) throw new Error('Expected invitation');
    // Removal can be interrupted between disabling the member and updating the invitation.
    await env.DB.prepare("UPDATE members SET disabled_at = '2026-10-03' WHERE id = ?1")
      .bind(member.id)
      .run();
    await activateFamilyInvitation(env.DB, invitation.id, invitation.access_policy_id);
    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
  });

  it('accepts only one concurrent re-invitation and rejects stale activation', async () => {
    const { admin, member, original } = await removedMemberFixture();
    const outcomes = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        beginFamilyInvitation(env.DB, admin.id, {
          email: 'RETURNING@example.com',
          displayName: 'Welcome back'
        })
      )
    );
    const prepared = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    expect(prepared).toHaveLength(1);
    const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
    expect(rejected).toHaveLength(3);
    for (const outcome of rejected) expect(outcome.reason).toBeInstanceOf(FamilyMemberInputError);
    const invitation = prepared[0]?.value;
    if (!invitation) throw new Error('Expected one prepared invitation');
    expect(invitation.id).not.toBe(original.id);
    await expect(
      activateFamilyInvitation(env.DB, original.id, original.access_policy_id)
    ).rejects.toThrow('could not be completed');
    await expect(completeFamilyMemberRemoval(env.DB, member.id)).rejects.toThrow('needs attention');
    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
    expect(
      await env.DB.prepare('SELECT id, status FROM family_invitations WHERE email = ?1')
        .bind(member.email)
        .first()
    ).toEqual({ id: invitation.id, status: 'pending' });
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());
    expect(await ensureMemberForEmail(env.DB, member.email)).toMatchObject({
      id: member.id,
      wishlistId: member.wishlistId
    });
  });

  it('keeps interrupted re-invitations disabled, visible and repairable', async () => {
    const { admin, member } = await removedMemberFixture();
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: member.email,
      displayName: 'Welcome back'
    });
    expect(await listFamilyPeople(env.DB)).toContainEqual(
      expect.objectContaining({ status: 'attention', id: invitation.id })
    );
    const policyId = crypto.randomUUID();
    await markFamilyInvitationForCleanup(env.DB, invitation.id, policyId);
    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
    const repair = await getFamilyInvitationForRepair(env.DB, admin.id, invitation.id);
    expect(repair.accessPolicyId).toBe(policyId);
    expect(await listFamilyPeople(env.DB)).toContainEqual(
      expect.objectContaining({ status: 'attention', id: invitation.id })
    );
    await expect(getFamilyInvitationForRepair(env.DB, member.id, invitation.id)).rejects.toThrow(
      'family organiser'
    );
    await activateFamilyInvitation(env.DB, repair.id, policyId);
    expect(await ensureMemberForEmail(env.DB, member.email)).toMatchObject({ id: member.id });
  });

  it('allows retrying a cancelled re-invitation without enabling the retained member', async () => {
    const { admin, member } = await removedMemberFixture();
    const input = { email: member.email, displayName: 'Welcome back' };
    const invitation = await beginFamilyInvitation(env.DB, admin.id, input);
    await cancelPendingFamilyInvitation(env.DB, invitation.id);
    await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
      'no longer has access'
    );
    const retried = await beginFamilyInvitation(env.DB, admin.id, input);
    await activateFamilyInvitation(env.DB, retried.id, crypto.randomUUID());
    expect(await ensureMemberForEmail(env.DB, member.email)).toMatchObject({
      id: member.id,
      wishlistId: member.wishlistId
    });
  });

  it('rolls back restored access when later wishlist provisioning fails', async () => {
    const { admin, member } = await removedMemberFixture();
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: member.email,
      displayName: 'Welcome back'
    });
    await env.DB.prepare(
      "CREATE TRIGGER fail_returning_wishlist BEFORE INSERT ON wishlists BEGIN SELECT RAISE(ABORT, 'test failure'); END"
    ).run();
    try {
      await expect(
        activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID())
      ).rejects.toThrow();
      expect(
        await env.DB.prepare(
          'SELECT status, access_policy_id FROM family_invitations WHERE id = ?1'
        )
          .bind(invitation.id)
          .first()
      ).toEqual({ status: 'pending', access_policy_id: null });
      await expect(ensureMemberForEmail(env.DB, member.email)).rejects.toThrow(
        'no longer has access'
      );
    } finally {
      await env.DB.prepare('DROP TRIGGER fail_returning_wishlist').run();
    }
    await activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID());
    expect(await ensureMemberForEmail(env.DB, member.email)).toMatchObject({ id: member.id });
  });

  it('backfills completed legacy invitations without changing existing member or wishlist IDs', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const active = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'waiting@example.com',
      displayName: 'Waiting relative'
    });
    const pending = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'pending@example.com',
      displayName: 'Pending relative'
    });
    const cleanup = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'cleanup@example.com',
      displayName: 'Cleanup relative'
    });
    await markFamilyInvitationForCleanup(env.DB, cleanup.id, crypto.randomUUID());
    await env.DB.prepare(
      "UPDATE family_invitations SET status = 'active', access_policy_id = ?1 WHERE id = ?2"
    )
      .bind(crypto.randomUUID(), active.id)
      .run();
    // Reconstruct the old test schema, then exercise the actual upgrade SQL.
    await env.DB.prepare('ALTER TABLE members DROP COLUMN first_signed_in_at').run();
    const migration = env.TEST_MIGRATIONS.find((entry) => entry.name.startsWith('0012'));
    if (!migration) throw new Error('Missing invitation migration');
    await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));
    expect(await ensureMemberForEmail(env.DB, admin.email)).toEqual(admin);
    expect(
      (await listFamilyPeople(env.DB)).find((person) => person.email === active.email)?.status
    ).toBe('waiting');
    const lists = await listFamilyWishlists(env.DB, admin.id);
    expect(lists).toHaveLength(2);
    const newList = lists.find((list) => !list.isOwn);
    expect(newList?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    await expect(ensureMemberForEmail(env.DB, pending.email)).rejects.toThrow(
      'completed family invitation'
    );
    await expect(ensureMemberForEmail(env.DB, cleanup.email)).rejects.toThrow(
      'completed family invitation'
    );
    expect((await ensureMemberForEmail(env.DB, active.email)).wishlistId).toBe(newList?.id);
  });

  it('safely repeats activation with the same policy without replacing the wishlist', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');
    const invitation = await beginFamilyInvitation(env.DB, admin.id, {
      email: 'repeat@example.com',
      displayName: 'Repeat relative'
    });
    const policyId = crypto.randomUUID();
    await activateFamilyInvitation(env.DB, invitation.id, policyId);
    const before = await listFamilyWishlists(env.DB, admin.id);
    await activateFamilyInvitation(env.DB, invitation.id, policyId);
    expect(await listFamilyWishlists(env.DB, admin.id)).toEqual(before);
    await expect(
      activateFamilyInvitation(env.DB, invitation.id, crypto.randomUUID())
    ).rejects.toThrow('could not be completed');
    expect(await listFamilyWishlists(env.DB, admin.id)).toEqual(before);
  });

  it('never permits removing the organiser', async () => {
    const admin = await ensureMemberForEmail(env.DB, 'admin@example.com', 'admin@example.com');

    await expect(prepareFamilyMemberRemoval(env.DB, admin.id, admin.id)).rejects.toThrow(
      'cannot be removed'
    );
  });
});
