import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { RouterContextProvider } from 'react-router';
import { expect, it } from 'vitest';

import { cloudflareContext, identityContext } from '../../app/lib/context';
import {
  setFamilyCurrency,
  setWishSettings,
  getWishSettings
} from '../../app/lib/db/family-settings';
import { ensureMemberForEmail } from '../../app/lib/db/members';
import { createWishlistShareLink, getSharedWishlist } from '../../app/lib/db/shared-wishlists';
import {
  createWishlistItem,
  listFamilyWishlists,
  updateWishlistItem,
  claimWishlistItem,
  setOwnClaimState
} from '../../app/lib/db/wishlists';
import { action as saveHome } from '../../app/routes/home';
import { action as saveCopies } from '../../app/routes/add';
import { inviteAndProvisionMember } from '../family-fixtures';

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

function formArgs(email: string, body: URLSearchParams, path = '/') {
  const context = new RouterContextProvider();
  context.set(cloudflareContext, {
    env: { ...env, INITIAL_ORGANISER_EMAIL: organiser },
    ctx: createExecutionContext(),
    cspNonce: 'test'
  });
  context.set(identityContext, { email, subject: 'test' });
  const url = new URL(path, 'https://wishlist.example');
  const request = new Request(url, { method: 'POST', body });
  return { context, request, params: {}, url, pattern: path };
}

it('enforces privacy when submitting native forms, editing a visible wish and switching organiser policy', async () => {
  const db = env.DB;
  const author = await ensureMemberForEmail(db, organiser, organiser);
  const recipient = await inviteAndProvisionMember(db, author, 'sam@example.com');
  const buyer = await inviteAndProvisionMember(db, author, 'pat@example.com');
  const wishlistId = recipient.wishlistId;
  const link = await createWishlistShareLink(db, author.id, wishlistId, 'Friend');
  await setFamilyCurrency(db, author.id, 'JPY');
  const read = async (viewer: string) =>
    (await listFamilyWishlists(db, viewer)).find((list) => list.id === wishlistId)?.items ?? [];
  const form = new URLSearchParams({
    ...wish,
    wishlistId,
    visibility: 'except-recipient',
    intent: 'add-wish'
  });
  const duplicate = new URLSearchParams(form);
  duplicate.append('visibility', 'everyone');
  expect(await saveHome(formArgs(organiser, duplicate))).toHaveProperty('error');
  const legacy = new URLSearchParams(form);
  legacy.set('intent', 'add-item');
  expect(await saveHome(formArgs(organiser, legacy))).toHaveProperty('error');
  expect(await read(author.id)).toHaveLength(0);
  expect(await saveHome(formArgs(organiser, form))).toMatchObject({ status: 302 });
  const [item] = await read(buyer.id);
  expect(item).toMatchObject({
    visibility: 'except-recipient',
    priceCurrency: 'JPY',
    addedBy: { displayName: author.displayName }
  });
  expect(await read(recipient.id)).toEqual([]);
  expect((await getSharedWishlist(db, link))?.items).toEqual([]);
  const edit = new URLSearchParams({
    ...wish,
    intent: 'edit-wish',
    itemId: item.id,
    wishlistId,
    previousVisibility: 'except-recipient',
    title: 'Revised'
  });
  expect(await saveHome(formArgs(buyer.email, edit))).toMatchObject({ status: 302 });
  await claimWishlistItem(db, buyer.id, item.id);
  await setWishSettings(db, author.id, 'family', 'hide', 'creator', 'show');
  expect((await read(buyer.id))[0]).toMatchObject({
    title: 'Revised',
    visibilityControl: 'family',
    addedBy: { displayName: author.displayName }
  });
  await createWishlistItem(db, author.id, wishlistId, {
    ...wish,
    title: 'Anonymous',
    visibility: 'except-recipient'
  });
  const anonymous = (await read(buyer.id)).find((i) => i.title === 'Anonymous');
  expect(anonymous).toMatchObject({ visibilityControl: 'family' });
  expect(anonymous).not.toHaveProperty('addedBy');
  await setWishSettings(db, author.id, 'creator', 'show', 'family', 'hide');
  expect(await getWishSettings(db)).toEqual({
    visibilityEditors: 'creator',
    showNewCreators: 'show'
  });
  expect((await read(buyer.id)).find((i) => i.title === 'Anonymous')).not.toHaveProperty('addedBy');
  edit.set('visibility', 'everyone');
  edit.set('confirmReveal', 'yes');
  expect(await saveHome(formArgs(buyer.email, edit))).toHaveProperty('error');
  expect(await read(recipient.id)).toEqual([]);
  const restrict = new URLSearchParams(edit);
  restrict.set('visibility', 'only-creator');
  restrict.set('confirmRestriction', 'yes');
  expect(await saveHome(formArgs(organiser, restrict))).toMatchObject({ status: 302 });
  await expect(setOwnClaimState(db, buyer.id, item.id, 'purchased')).rejects.toThrow(
    'no longer visible'
  );
  await expect(
    updateWishlistItem(db, buyer.id, item.id, { ...wish, priceCurrency: 'USD' })
  ).rejects.toThrow('couldn’t find');
  const conflict = await saveHome(
    formArgs(
      buyer.email,
      new URLSearchParams({ wishlistId, itemId: item.id, intent: 'mark-purchased' })
    )
  );
  expect(conflict).toMatchObject({
    init: { status: 409 },
    data: { unavailableAction: 'mark it as bought' }
  });
  expect(JSON.stringify(conflict)).not.toContain(item.id);
  expect((await getSharedWishlist(db, link))?.items).toEqual([]);
  const copies = new URLSearchParams({
    ...wish,
    intent: 'add-wish',
    title: 'Shop',
    visibility: 'everyone',
    confirmReveal: 'yes'
  });
  copies.append('targetWishlistIds', wishlistId);
  copies.append('targetWishlistIds', author.wishlistId);
  expect(await saveCopies(formArgs(organiser, copies, '/add'))).toMatchObject({ status: 302 });
  expect((await read(author.id)).find((i) => i.title === 'Shop')).toMatchObject({
    visibility: 'only-creator'
  });
  expect((await read(buyer.id)).find((i) => i.title === 'Shop')).toBeUndefined();
  expect((await listFamilyWishlists(db, author.id))[0].items[0]).toMatchObject({
    visibility: 'everyone'
  });
});
