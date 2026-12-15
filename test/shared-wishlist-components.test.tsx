import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { SharedWishlistItem } from '../app/lib/db/shared-wishlists';
import SharedWishlistPage, { ErrorBoundary } from '../app/routes/shared-wishlist';

describe('shared wishlist reservation presentation', () => {
  it('gives guests a way to recover from a stopped link without family sign-in', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary
        params={{ token: 'a'.repeat(22) }}
        error={{ status: 404, statusText: 'Not Found', internal: false, data: null }}
      />
    );
    expect(html).toContain('send you a new link');
    expect(html).not.toContain('href="/"');
    expect(html).toContain('href="/shared/cookies"');
  });

  it('describes an empty shared list in terms of what was shared', () => {
    const token = 'a'.repeat(22);
    const loaderData = { wishlists: [{ id: 'list-1', ownerDisplayName: 'Sam', items: [] }], token };
    const html = renderToStaticMarkup(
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
    );

    expect(html).toContain('0 shared wishes');
    expect(html).toContain('No wishes have been shared on this list.');
  });

  it.each(['available', 'reserved', 'yours', 'bought'] as const)(
    'marks reserved and bought rows using only the guest-visible state: %s',
    (reservation: SharedWishlistItem['reservation']) => {
      const token = 'a'.repeat(22);
      const loaderData = {
        wishlists: [
          {
            id: 'list-1',
            ownerDisplayName: 'Sam',
            items: [
              {
                id: 'wish-1',
                title: 'A good book',
                notes: 'The illustrated edition',
                productUrl: 'https://example.com/book',
                imageUrl: null,
                priceAmountMinor: 1500,
                priceCurrency: 'JPY',
                priority: 'high' as const,
                reservation
              }
            ]
          }
        ],
        token
      };
      const html = renderToStaticMarkup(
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
      );

      expect(html).toContain('A good book');
      expect(html).toContain('About JP¥1,500');
      expect(html).toContain('1 shared wish</p>');
      expect(html).toMatch(
        /class="priority priority-high"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Top wish<\/span>/
      );
      expect(html).not.toContain('guest-sharing-intro');
      expect(html).not.toContain('Keep or recover');
      expect(html).not.toContain('recoveryCode');
      expect(html).not.toContain('confirm-claim');
      expect(html).toContain('data-cookie-notice="true" hidden=""');
      expect(html).toMatch(/<a href="\/shared\/cookies"[^>]*>Cookies &amp; privacy<\/a>/);
      expect(html).not.toContain('aria-label="Shared wishlists"');
      expect(html).toContain('<h3 id="wish-title-wish-1">A good book</h3>');
      expect(html).toContain('<summary aria-controls="wish-title-wish-1">');
      expect(html).toContain('<details class="wish-title-toggle" hidden="">');
      expect(html).toContain('The illustrated edition');
      expect(html).toContain('href="https://example.com/book" target="_blank" rel="noreferrer"');
      if (reservation === 'bought') {
        expect(html).toContain('class="wish-row shared-wish-row wish-row-high wish-row-bought"');
        expect(html).toMatch(
          /<span class="wish-gift-label"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Bought<\/span>/
        );
        expect(html).not.toContain('wish-row-reserved');
        expect(html).toContain('You’ve bought this');
        expect(html).toContain('method="post"');
        expect(html).toContain('value="unbought"');
        expect(html).toContain('Mark as not bought');
      } else {
        expect(html).not.toContain('wish-row-bought');
        expect(html).not.toContain('You’ve bought this');
        if (reservation === 'available') {
          expect(html).not.toContain('wish-row-reserved');
          expect(html).not.toContain('wish-gift-label');
          expect(html).toContain('Available to give');
          expect(html).toContain('I’ll get this');
        } else {
          expect(html).toContain(
            'class="wish-row shared-wish-row wish-row-high wish-row-reserved"'
          );
          expect(html).toMatch(
            /<span class="wish-gift-label"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Reserved<\/span>/
          );
          expect(html).not.toContain('I’ll get this');
        }
      }
      if (reservation === 'reserved') {
        expect(html).not.toContain('value="bought"');
        expect(html).not.toContain('value="unbought"');
        expect(html).not.toContain('value="release"');
      }
      if (reservation === 'yours') {
        expect(html).toContain('You’re getting this');
        expect(html).toContain('value="bought"');
        expect(html).toContain('value="release"');
      }
    }
  );
});
