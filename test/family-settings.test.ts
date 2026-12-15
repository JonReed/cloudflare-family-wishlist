import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { RouterContextProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { cloudflareContext, identityContext } from '../app/lib/context';
import { parsePrice, priceDigits, priceInputValue } from '../app/lib/currency';
import {
  getFamilyCurrency,
  setFamilyCurrency,
  setWishSettings
} from '../app/lib/db/family-settings';
import { ensureMemberForEmail } from '../app/lib/db/members';
import { createWishlistShareLink, getSharedWishlist } from '../app/lib/db/shared-wishlists';
import {
  createWishlistItem,
  createWishlistItems,
  listFamilyWishlists,
  updateWishlistItem,
  WishlistCurrencyChangedError
} from '../app/lib/db/wishlists';
import { itemInput } from '../app/lib/wishlist-form-draft';
import { action, loader } from '../app/routes/family';
import { inviteAndProvisionMember } from './family-fixtures';

const organiser = 'admin@example.com';
const wish = {
  title: 'Book',
  price: '12.50',
  notes: '',
  priority: 'normal',
  productUrl: '',
  imageUrl: ''
};

function routeArgs(email: string, choices?: string[]) {
  const context = new RouterContextProvider();
  context.set(cloudflareContext, {
    env: { ...env, INITIAL_ORGANISER_EMAIL: organiser },
    ctx: createExecutionContext(),
    cspNonce: 'test'
  });
  context.set(identityContext, { email, subject: 'test' });
  const url = new URL('https://wishlist.example/family');
  const body = new URLSearchParams({ intent: 'save-family-settings' });
  for (const code of choices ?? []) body.append('currency', code);
  const request = new Request(url, choices ? { method: 'POST', body } : {});
  return { context, request, params: {}, url, pattern: '/family' };
}

describe('household currency', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM wishlist_share_links'),
      env.DB.prepare('DELETE FROM items'),
      env.DB.prepare('DELETE FROM wishlists'),
      env.DB.prepare('DELETE FROM family_invitations'),
      env.DB.prepare('DELETE FROM members')
    ]);
  });

  afterEach(async () => {
    await env.DB.prepare(
      "UPDATE family_settings SET currency = 'GBP', visibility_editors = 'creator', show_new_creators = 1"
    ).run();
  });

  it('shows the organiser a broad choice, saves the default and rejects invalid submissions', async () => {
    const initial = await loader(routeArgs(organiser));
    expect(initial.settings?.currency).toBe('GBP');
    expect(initial.settings?.currencyOptions.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['AUD', 'CAD', 'EUR', 'GBP', 'INR', 'JPY', 'KWD', 'USD', 'ZAR'])
    );
    expect(await action(routeArgs(organiser, ['EUR']))).toEqual({ savedCurrency: 'EUR' });
    for (const choices of [[], [''], ['AAA'], ['usd'], ['EUR', 'USD'], ['€']]) {
      expect(await action(routeArgs(organiser, choices))).toMatchObject({
        init: { status: 400 },
        data: { settingsError: true }
      });
    }
    expect((await loader(routeArgs(organiser))).settings?.currency).toBe('EUR');
  });

  it('rejects ambiguous and non-POST settings requests without changing the default', async () => {
    const args = routeArgs(organiser, ['JPY']);
    const body = await args.request.formData();
    const put = await action({ ...args, request: new Request(args.url, { method: 'PUT', body }) });
    expect(put).toMatchObject({ status: 405 });
    body.append('intent', 'add-member');
    const duplicate = await action({
      ...args,
      request: new Request(args.url, { method: 'POST', body })
    });
    expect(duplicate).toMatchObject({ init: { status: 400 }, data: { settingsError: true } });
    expect(await getFamilyCurrency(env.DB)).toBe('GBP');
  });

  it('lets only the organiser save wish settings and rejects stale or ambiguous forms', async () => {
    const initial = { visibilityEditors: 'creator', showNewCreators: 'show' };
    const changed = { visibilityEditors: 'family', showNewCreators: 'hide' };
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const relative = await inviteAndProvisionMember(env.DB, admin, 'relative@example.com');
    const post = (email: string, edit?: (form: URLSearchParams) => void) => {
      const args = routeArgs(email);
      const body = new URLSearchParams({
        intent: 'save-wish-settings',
        ...changed,
        previousEditors: 'creator',
        previousNames: 'show'
      });
      edit?.(body);
      return action({ ...args, request: new Request(args.url, { method: 'POST', body }) });
    };
    expect((await loader(routeArgs(organiser))).settings?.wishSettings).toEqual(initial);
    expect((await loader(routeArgs(relative.email))).settings).toBeNull();
    expect(await post(relative.email)).toMatchObject({ init: { status: 403 } });
    await expect(
      setWishSettings(env.DB, relative.id, 'family', 'hide', 'creator', 'show')
    ).rejects.toThrow();
    for (const field of [
      'visibilityEditors',
      'showNewCreators',
      'previousEditors',
      'previousNames',
      'intent'
    ]) {
      expect(await post(organiser, (form) => form.append(field, 'family'))).toMatchObject({
        init: { status: 400 }
      });
    }
    expect(await post(organiser, (form) => form.set('visibilityEditors', 'all'))).toMatchObject({
      init: { status: 400 }
    });
    expect(await post(organiser, (form) => form.delete('showNewCreators'))).toMatchObject({
      init: { status: 400 }
    });
    expect(await post(organiser)).toEqual({ savedWishes: changed });
    expect(await post(organiser, (form) => form.set('showNewCreators', 'show'))).toMatchObject({
      init: { status: 400 }
    });
    expect(await getFamilyCurrency(env.DB)).toBe('GBP');
    await setFamilyCurrency(env.DB, admin.id, 'EUR');
    expect((await loader(routeArgs(organiser))).settings?.wishSettings).toEqual(changed);
  });

  it('round trips a price in every currency offered by the organiser form', async () => {
    const { settings } = await loader(routeArgs(organiser));
    if (!settings) throw new Error('Expected organiser settings');
    for (const { code } of settings.currencyOptions) {
      const digits = priceDigits(code);
      expect(parsePrice(priceInputValue(12345, digits), digits), code).toBe(12345);
    }
  });

  it('treats older forms as GBP and rejects repeated currency fields', async () => {
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const form = new FormData();
    for (const [key, value] of Object.entries(wish)) form.set(key, value);
    const save = () => createWishlistItem(env.DB, admin.id, admin.wishlistId, itemInput(form));
    await save();
    await setFamilyCurrency(env.DB, admin.id, 'EUR');
    await expect(save()).rejects.toBeInstanceOf(WishlistCurrencyChangedError);
    form.append('priceCurrency', 'EUR');
    form.append('priceCurrency', 'GBP');
    await expect(save()).rejects.toThrow('currency');
    expect((await listFamilyWishlists(env.DB, admin.id))[0].items).toMatchObject([
      { priceCurrency: 'GBP', priceAmountMinor: 1250 }
    ]);
  });

  it('enforces organiser access in the route and in the database write', async () => {
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const bob = await inviteAndProvisionMember(env.DB, admin, 'bob@example.com');
    expect((await loader(routeArgs(bob.email))).settings).toBeNull();
    expect(await action(routeArgs(bob.email, ['USD']))).toMatchObject({
      init: { status: 403 },
      data: { settingsError: true }
    });
    await expect(setFamilyCurrency(env.DB, bob.id, 'USD')).rejects.toThrow('organiser');
    await env.DB.prepare("UPDATE members SET disabled_at = '2026-01-01' WHERE id = ?1")
      .bind(admin.id)
      .run();
    try {
      await expect(setFamilyCurrency(env.DB, admin.id, 'USD')).rejects.toThrow('organiser');
    } finally {
      await env.DB.prepare('UPDATE members SET disabled_at = NULL WHERE id = ?1')
        .bind(admin.id)
        .run();
    }
    expect(await getFamilyCurrency(env.DB)).toBe('GBP');
  });

  it('does not let a stale empty edit erase a price added in a different currency', async () => {
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const empty = { ...wish, price: '', priceCurrency: 'GBP' };
    await createWishlistItem(env.DB, admin.id, admin.wishlistId, empty);
    const item = (await listFamilyWishlists(env.DB, admin.id))[0].items[0];
    await setFamilyCurrency(env.DB, admin.id, 'EUR');
    await updateWishlistItem(env.DB, admin.id, item.id, { ...wish, priceCurrency: 'EUR' });
    await expect(
      updateWishlistItem(env.DB, admin.id, item.id, { ...empty, title: 'Earlier edit' })
    ).rejects.toThrow('changed');
    expect((await listFamilyWishlists(env.DB, admin.id))[0].items[0]).toMatchObject({
      title: 'Book',
      priceAmountMinor: 1250,
      priceCurrency: 'EUR'
    });
    await updateWishlistItem(env.DB, admin.id, item.id, { ...empty, priceCurrency: 'EUR' });
    expect((await listFamilyWishlists(env.DB, admin.id))[0].items[0].priceCurrency).toBeNull();
  });

  it('keeps previous prices on edits and sharing links, and uses the new unit on every copy', async () => {
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const sam = await inviteAndProvisionMember(env.DB, admin, 'sam@example.com');
    const token = await createWishlistShareLink(env.DB, admin.id, sam.wishlistId, 'Friend');
    await createWishlistItem(env.DB, sam.id, sam.wishlistId, wish);
    const original = (await listFamilyWishlists(env.DB, sam.id))[0].items[0];
    await setFamilyCurrency(env.DB, admin.id, 'JPY');
    const lists = [sam.wishlistId, admin.wishlistId];
    await expect(
      createWishlistItems(env.DB, sam.id, lists, { ...wish, priceCurrency: 'GBP' })
    ).rejects.toThrow('currency');
    await expect(
      createWishlistItem(env.DB, sam.id, sam.wishlistId, { ...wish, priceCurrency: 'JPY' })
    ).rejects.toThrow('JPY');
    await expect(
      updateWishlistItem(env.DB, sam.id, original.id, { ...wish, priceCurrency: 'JPY' })
    ).rejects.toThrow('currency');
    await updateWishlistItem(env.DB, sam.id, original.id, {
      ...wish,
      priceCurrency: 'GBP',
      title: 'Old book'
    });
    await createWishlistItems(env.DB, sam.id, lists, {
      ...wish,
      price: '1800',
      priceCurrency: 'JPY'
    });

    const [own, other] = await listFamilyWishlists(env.DB, sam.id);
    expect(own.items).toHaveLength(2);
    expect(own.items.every((item) => !('claim' in item))).toBe(true);
    expect(other.items).toMatchObject([{ priceAmountMinor: 1800, priceCurrency: 'JPY' }]);
    expect((await getSharedWishlist(env.DB, token))?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Old book',
          priceAmountMinor: 1250,
          priceCurrency: 'GBP'
        }),
        expect.objectContaining({ title: 'Book', priceAmountMinor: 1800, priceCurrency: 'JPY' })
      ])
    );
    await updateWishlistItem(env.DB, sam.id, original.id, { ...wish, price: '' });
    expect(
      (await getSharedWishlist(env.DB, token))?.items.find((i) => i.id === original.id)
    ).toMatchObject({
      priceAmountMinor: null,
      priceCurrency: null
    });
    await setFamilyCurrency(env.DB, admin.id, 'KWD');
    await updateWishlistItem(env.DB, sam.id, original.id, {
      ...wish,
      price: '4,025',
      priceCurrency: 'KWD'
    });
    expect(
      (await getSharedWishlist(env.DB, token))?.items.find((i) => i.id === original.id)
    ).toMatchObject({
      priceAmountMinor: 4025,
      priceCurrency: 'KWD'
    });
  });

  it('never relabels a draft when a currency change races a multi-list save', async () => {
    const admin = await ensureMemberForEmail(env.DB, organiser, organiser);
    const bob = await inviteAndProvisionMember(env.DB, admin, 'bob@example.com');
    const [save, change] = await Promise.allSettled([
      createWishlistItems(env.DB, bob.id, [bob.wishlistId, admin.wishlistId], {
        ...wish,
        priceCurrency: 'GBP'
      }),
      setFamilyCurrency(env.DB, admin.id, 'EUR')
    ]);
    expect(change.status).toBe('fulfilled');
    const lists = await listFamilyWishlists(env.DB, bob.id);
    for (const list of lists) {
      if (save.status === 'rejected') expect(list.items).toHaveLength(0);
      else expect(list.items).toMatchObject([{ priceCurrency: 'GBP', priceAmountMinor: 1250 }]);
    }
  });
});
