import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ItemFields } from '../app/components/wishlist/item-fields';
import { WishlistItemRow } from '../app/components/wishlist/item-row';
import { VisibilityField } from '../app/components/wishlist/visibility-field';
import { productFormDraft, submittedWishDraft } from '../app/lib/wishlist-form-draft';
import type { FamilyWishlist, WishlistItem } from '../app/lib/db/wishlists';

const ownItem: WishlistItem = {
  id: 'wish-1',
  title: 'A good book',
  notes: null,
  productUrl: null,
  imageUrl: null,
  priceAmountMinor: null,
  priceCurrency: null,
  priority: 'normal',
  visibility: 'everyone',
  claimVisibility: 'hidden'
};

function rowHtml(
  item: WishlistItem,
  isOwn = true,
  wasJustEdited = false,
  eligibleBuyers: FamilyWishlist['owner'][] = [],
  initialEditDraft?: ReturnType<typeof submittedWishDraft>,
  initiallyEditing = false
) {
  const wishlist: FamilyWishlist = {
    id: 'list-1',
    owner: { id: 'member-1', displayName: 'Sam' },
    isOwn,
    items: [item]
  };
  const Routes = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <ul>
          <WishlistItemRow
            wishlist={wishlist}
            currency="GBP"
            item={item}
            eligibleBuyers={eligibleBuyers}
            wasJustEdited={wasJustEdited}
            initiallyEditing={initiallyEditing}
            initialEditDraft={initialEditDraft}
            onItemEdited={vi.fn()}
            onEditorOpened={vi.fn()}
            onRemovalStart={vi.fn()}
            onEditError={vi.fn()}
          />
        </ul>
      )
    }
  ]);
  return renderToStaticMarkup(<Routes initialEntries={['/']} />);
}

describe('extracted wishlist components', () => {
  const editingRow = (item: WishlistItem, isOwn = true) =>
    rowHtml(item, isOwn, false, [], undefined, true);

  it('only renders the detailed form when the edit link is opened', () => {
    const html = rowHtml(ownItem);
    expect(html).toContain('href="/?list=list-1&amp;edit=wish-1#edit-wish-1"');
    expect(html).not.toContain('class="edit-form"');
    expect(html).not.toContain('name="previousVisibility"');
    const open = editingRow(ownItem);
    expect(open).toContain('id="edit-wish-1"');
    expect(open).toContain('value="edit-wish"');
    expect(open).toContain('<summary>Edit this wish</summary>');
    expect(open).toContain('value="A good book"');
  });

  it('uses the saved currency and its precision on the row and edit form', () => {
    const html = editingRow({ ...ownItem, priceAmountMinor: 1800, priceCurrency: 'JPY' });
    expect(html).toContain('About JP¥1,800');
    expect(html).toContain('Rough price (JPY)');
    expect(html).toContain('name="priceCurrency" value="JPY"');
    expect(html).toContain('value="1800"');
    expect(html).not.toContain('£');
  });

  it('retains the full saved title and a labelled disclosure for progressive truncation', () => {
    const title = 'A very detailed product name with size, colour and edition information '.repeat(
      2
    );
    const html = rowHtml({ ...ownItem, title });

    expect(html).toContain(`<h3 id="wish-title-wish-1">${title}</h3>`);
    expect(html).toContain('<details class="wish-title-toggle" hidden="">');
    expect(html).toContain('<summary aria-controls="wish-title-wish-1">');
    expect(html).toContain('Show full title');
    expect(html).toContain('Show less');
    expect(html).not.toContain('wish-title-enhanced');
  });

  it('hotlinks product pictures without sending the wishlist referrer', () => {
    const html = rowHtml({ ...ownItem, imageUrl: 'https://cdn.example.com/book.webp' });
    expect(html).toContain('src="https://cdn.example.com/book.webp"');
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).not.toContain('/product-image?');
  });
  it('keeps price with details and puts buying and edit dropdown controls in one footer', () => {
    const html = rowHtml({
      ...ownItem,
      productUrl: 'https://example.com/book',
      priceAmountMinor: 1500,
      priceCurrency: 'GBP'
    });
    expect(html).toContain('<div class="wish-footer"><div class="wish-meta">');
    expect(html).toContain('About £15.00');
    expect(html.indexOf('About £15.00')).toBeLessThan(html.indexOf('class="wish-footer"'));
    expect(html).toContain('class="wish-more"');
    expect(html).toMatch(/<summary>Edit this wish <svg [^>]*aria-hidden="true"/);
  });

  it('keeps saved feedback outside the edit control and preserves the external shop link', () => {
    const html = rowHtml({ ...ownItem, productUrl: 'https://example.com/book' }, true, true);
    expect(html).toContain('>Edit this wish</a>');
    expect(html).toContain('aria-live="polite">Changes saved.</span>');
    expect(html).toContain('href="https://example.com/book" target="_blank" rel="noreferrer"');
    expect(html).toContain('See where to find it');
  });

  it('keeps owner rows free of gift coordination and normal-priority labels', () => {
    const html = rowHtml(ownItem);
    expect(html).not.toContain('claim-item');
    expect(html).not.toContain('wish-claim');
    expect(html).not.toContain('wish-row-bought');
    expect(html).not.toContain('wish-gift-label');
    expect(html).not.toContain('class="priority');
    expect(html).not.toContain('value="edit-wish"');
    expect(html).toContain('Yes, remove this wish');
    expect(html).toContain('method="post"');
  });

  it('retains top wish labels and unclaimed gift-giver controls', () => {
    const html = rowHtml(
      { ...ownItem, claimVisibility: 'visible', claim: null, priority: 'high' },
      false
    );
    expect(html).toMatch(
      /class="priority priority-high"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Top wish<\/span>/
    );
    expect(html).toContain('value="claim-item"');
    expect(html).not.toMatch(/wish-row-(reserved|bought)|wish-gift-label/);
    expect(html).toContain('I’ll get this');
    expect(html.indexOf('class="wish-footer"')).toBeLessThan(html.indexOf('value="claim-item"'));
  });

  it('keeps the lower priority label text-only', () => {
    expect(rowHtml({ ...ownItem, priority: 'low' })).toContain(
      '<span class="priority priority-low">Nice to have</span>'
    );
  });

  it('labels restricted wishes beside the title and credits other contributors separately', () => {
    const item = {
      ...ownItem,
      visibilityControl: 'creator' as const,
      addedBy: { displayName: 'Alex', isViewer: true, isWishlistOwner: false }
    };
    const everyone = editingRow(item, false);
    expect(everyone).not.toContain('class="wish-audience"');
    expect(everyone).toContain('<p class="wish-attribution">Added by you</p>');
    expect(everyone).toContain('>Only you</option>');

    const privateWish = rowHtml({ ...item, visibility: 'only-creator' }, false);
    expect(privateWish).toMatch(
      /class="wish-heading">.*<span class="wish-audience">.*aria-hidden="true".*<span>Only you<\/span><\/span><\/div>/
    );
    expect(privateWish).toContain('<p class="wish-attribution">Added by you</p>');

    const surprise = editingRow(
      {
        ...item,
        visibility: 'except-recipient',
        visibilityControl: 'family',
        addedBy: { ...item.addedBy, isViewer: false }
      },
      false
    );
    expect(surprise).toMatch(
      /class="wish-heading">.*<span class="wish-audience">.*aria-hidden="true".*<span>Hidden from Sam<\/span><\/span><\/div>/
    );
    expect(surprise).toContain('<p class="wish-attribution">Added by Alex</p>');
    expect(surprise).toContain('>Family except Sam</option>');
    expect(surprise).toContain('>Everyone</option>');
    expect(surprise).toMatch(/<option value="only-creator" disabled=""[^>]*>Only Alex<\/option>/);
    expect(surprise).toContain('aria-describedby="edit-wish-1-visibility-guidance"');
    expect(surprise).toContain(
      '<p>Only Alex can make this wish private.</p><p class="everyone-guidance"><strong>Everyone</strong> includes Sam and anyone with a shared link.</p>'
    );

    const recipientView = editingRow(
      { ...item, addedBy: { ...item.addedBy, isViewer: false } },
      true
    );
    expect(recipientView).not.toContain('name="visibility"');
    expect(recipientView).toContain('<p class="wish-attribution">Added by Alex</p>');

    const wishlistOwnerWish = {
      ...ownItem,
      addedBy: { displayName: 'Sam', isViewer: false, isWishlistOwner: true }
    };
    const otherList = editingRow(wishlistOwnerWish, false);
    expect(otherList).toContain('<p class="wish-attribution">Added by Sam</p>');
    expect(otherList).not.toContain('name="visibility"');
    const ownList = rowHtml({
      ...wishlistOwnerWish,
      addedBy: { ...wishlistOwnerWish.addedBy, isViewer: true }
    });
    expect(ownList).not.toContain('class="wish-attribution"');
  });

  it('keeps the native visibility picker and confirmations in order before saving', () => {
    const html = editingRow(
      {
        ...ownItem,
        visibility: 'except-recipient',
        visibilityControl: 'creator' as const,
        addedBy: { displayName: 'Alex', isViewer: true, isWishlistOwner: false }
      },
      false
    );

    expect(html).toContain(
      '<label for="edit-wish-1-visibility" class="form-label" id="edit-wish-1-visibility-label">Visible to'
    );
    expect(html).toContain(
      '<select id="edit-wish-1-visibility" name="visibility" aria-describedby="edit-wish-1-visibility-guidance" class="form-control">'
    );
    expect(html).toContain(
      '<p class="everyone-guidance"><strong>Everyone</strong> includes Sam and anyone with a shared link.</p>'
    );
    expect(html).toContain('value="except-recipient" selected="">Family except Sam</option>');
    expect(html).toContain('value="only-creator" data-visibility-notice="restrict"');
    expect(html).not.toContain('can make this wish private.');
    expect(html).toContain('value="everyone" data-visibility-notice="reveal">Everyone</option>');
    expect(html.indexOf('name="visibility"')).toBeLessThan(html.indexOf('name="confirmReveal"'));
    expect(html.indexOf('name="confirmRestriction"')).toBeLessThan(html.indexOf('Save changes'));
  });

  it.each([undefined, 'everyone', 'except-recipient', 'only-creator'] as const)(
    'puts Everyone first without a confirmation and preserves a draft choice of %s',
    (draft) => {
      const html = renderToStaticMarkup(
        <VisibilityField
          id="add-list-visibility"
          wishlist={{
            id: 'list-1',
            owner: { id: 'member-1', displayName: 'Sam' },
            isOwn: false,
            items: []
          }}
          draft={draft}
        />
      );

      expect(html.match(/<option value="[^"]+"/g)).toEqual([
        '<option value="everyone"',
        '<option value="except-recipient"',
        '<option value="only-creator"'
      ]);
      expect(html).toContain(`value="${draft ?? 'everyone'}" selected=""`);
      expect(html).not.toContain('data-visibility-notice');
      expect(html).not.toContain('name="confirmReveal"');
      expect(html).not.toContain('name="confirmRestriction"');
    }
  );

  it('defaults to Everyone for copies on other lists without requiring a second step', () => {
    const html = renderToStaticMarkup(<VisibilityField id="bookmarklet-visibility" />);
    expect(html).toContain('name="visibility"');
    expect(html).toContain('value="everyone" selected="">Everyone</option>');
    expect(html).toContain('>Family except the list owner</option>');
    expect(html).toContain('>Only you</option>');
    expect(html).not.toContain('name="confirmReveal"');
  });

  it('offers assignment only for a visible guest reservation with eligible buyers', () => {
    const guestItem: WishlistItem = {
      ...ownItem,
      claimVisibility: 'visible',
      claim: {
        state: 'purchased',
        claimedByMemberId: null,
        claimedByDisplayName: 'Guest link',
        isClaimedByViewer: false,
        guestReservedAt: '2026-10-01T12:00:00.000Z'
      }
    };
    const buyers = [{ id: 'alex', displayName: 'Alex' }];
    const html = rowHtml(guestItem, false, false, buyers);
    expect(html).toContain(
      'Guest link has bought this</p><details class="guest-reservation-dialog"><summary class="button-text">Manage reservation</summary>'
    );
    expect(html.indexOf('Manage reservation')).toBeLessThan(html.indexOf('class="wish-footer"'));
    expect(html).toContain('value="release-guest"');
    expect(html).toContain('<option value="alex">Alex</option>');
    expect(html).toContain('value="assign-guest"');
    expect(rowHtml(guestItem, false)).not.toContain('assign-guest');
    expect(rowHtml(guestItem, false)).toContain('Manage reservation');
    expect(rowHtml(guestItem, true, false, buyers)).not.toContain('Manage reservation');
    expect(rowHtml(guestItem, true, false, buyers)).not.toContain('assign-guest');
    expect(
      rowHtml(
        { ...guestItem, claim: { ...guestItem.claim!, claimedByMemberId: 'alex' } },
        false,
        false,
        buyers
      )
    ).not.toContain('assign-guest');
  });

  it.each(['claimed', 'purchased'] as const)(
    'separates own %s status from compact actions',
    (state) => {
      const html = rowHtml(
        {
          ...ownItem,
          claimVisibility: 'visible',
          claim: {
            state,
            claimedByMemberId: 'giver',
            claimedByDisplayName: 'Alex',
            isClaimedByViewer: true
          }
        },
        false
      );
      expect(html).toContain('class="wish-gift-status"');
      expect(html.indexOf('class="wish-gift-status"')).toBeLessThan(
        html.indexOf('class="wish-footer"')
      );
      if (state === 'claimed') {
        expect(html).not.toContain('wish-row-bought');
        expect(html).toContain('wish-row-reserved');
        expect(html).toMatch(/class="wish-gift-label">.*?<\/svg> Reserved<\/span>/);
        expect(html).toContain('You’re getting this');
        expect(html).toContain('Mark as bought');
        expect(html).toContain('Cancel claim');
      } else {
        expect(html).toContain('wish-row-bought');
        expect(html).toMatch(
          /<span class="wish-gift-label"><svg [^>]*aria-hidden="true"[^>]*>.*?<\/svg> Bought<\/span>/
        );
        expect(html).toContain('You’ve bought this');
        expect(html).toContain('Mark as not bought');
        expect(html).toContain('value="mark-not-purchased"');
        expect(html).not.toContain('value="unclaim-item"');
      }
    }
  );

  it.each([
    ['another member', 'giver', 'Alex'],
    ['a guest', null, 'A guest']
  ] as const)(
    'marks a purchase by %s across the row without offering their purchase controls',
    (_giver, memberId, displayName) => {
      const html = rowHtml(
        {
          ...ownItem,
          priority: 'high',
          claimVisibility: 'visible',
          claim: {
            state: 'purchased',
            claimedByMemberId: memberId,
            claimedByDisplayName: displayName,
            isClaimedByViewer: false
          }
        },
        false
      );
      expect(html).toContain('wish-row-bought');
      expect(html).toContain('wish-gift-label');
      expect(html).toContain(`${displayName} has bought this`);
      expect(html).toContain('priority-high');
      expect(html).toContain('Top wish');
      expect(html).not.toContain('value="mark-purchased"');
      expect(html).not.toContain('value="mark-not-purchased"');
    }
  );

  it.each(['claimed', 'purchased'] as const)('hides %s highlights from the owner', (state) => {
    const item: WishlistItem = {
      ...ownItem,
      claimVisibility: 'visible',
      claim: {
        state,
        claimedByMemberId: 'giver',
        claimedByDisplayName: 'Alex',
        isClaimedByViewer: false
      }
    };
    for (const html of [rowHtml(item, true), rowHtml(ownItem, false)]) {
      expect(html).not.toMatch(/wish-row-(reserved|bought)/);
      expect(html).not.toContain('wish-gift-label');
      expect(html).not.toContain('has bought this');
      expect(html).not.toContain('is getting this');
      expect(html).not.toContain('Mark as not bought');
    }
  });

  it('shows another giver’s status without any gift mutation controls', () => {
    const html = rowHtml(
      {
        ...ownItem,
        claimVisibility: 'visible',
        claim: {
          state: 'claimed',
          claimedByMemberId: 'giver',
          claimedByDisplayName: 'Alex',
          isClaimedByViewer: false
        }
      },
      false
    );
    expect(html).toContain('Alex is getting this');
    expect(html).toContain('wish-row-reserved');
    expect(html).toMatch(/class="wish-gift-label">.*?<\/svg> Reserved<\/span>/);
    expect(html).not.toContain('value="claim-item"');
    expect(html).not.toContain('value="unclaim-item"');
    expect(html).not.toContain('value="mark-purchased"');
  });

  it('preserves add-field hooks and the ordering of priority choices', () => {
    const html = renderToStaticMarkup(
      <ItemFields currency="GBP" formId="add-list" recipientName="you" urlFirst />
    );
    expect(html).toContain('data-product-url');
    expect(html).toContain('data-product-title');
    expect(html.indexOf('value="high"')).toBeLessThan(html.indexOf('value="normal"'));
    expect(html.indexOf('value="normal"')).toBeLessThan(html.indexOf('value="low"'));
  });

  it('keeps the draft but never copies a stale price into a different currency', () => {
    const form = new FormData();
    form.set('title', 'Studio notebook');
    form.set('price', '12.45');
    form.set('priceCurrency', 'EUR');
    const render = (currency: string) =>
      renderToStaticMarkup(
        <ItemFields
          currency={currency}
          formId="add-list"
          recipientName="you"
          urlFirst
          draft={submittedWishDraft(form)}
        />
      );
    expect(render('EUR')).toContain('value="12.45"');
    const updated = render('JPY');
    expect(updated).toContain('value="Studio notebook"');
    expect(updated).toContain('Rough price (JPY)');
    expect(updated).not.toContain('12.45');
  });

  it('reopens a rejected native edit with the submitted fields while showing the saved wish', () => {
    const form = new FormData();
    form.set('title', 'Edited title');
    form.set('notes', 'New notes');
    const html = rowHtml(ownItem, true, false, [], submittedWishDraft(form));
    expect(html).toMatch(/<details[^>]*open=""[^>]*class="wish-more"/);
    expect(html).toMatch(/<details[^>]*open=""[^>]*class="edit-panel"/);
    expect(html).toContain('value="Edited title"');
    expect(html).toContain('New notes</textarea>');
    expect(html).toContain('A good book</h3>');
  });

  it('retains editable fields after a rejected submission and bounds the returned draft', () => {
    const form = new FormData();
    form.set('productUrl', 'ftp://shop.example/gift');
    form.set('title', 'My wish');
    form.set('notes', 'a'.repeat(2100));
    form.set('price', '12.40');
    form.set('imageUrl', 'https://shop.example/photo');
    form.set('priority', 'low');
    expect(submittedWishDraft(form)).toEqual({
      productUrl: 'ftp://shop.example/gift',
      title: 'My wish',
      notes: 'a'.repeat(2000),
      price: '12.40',
      priceCurrency: 'GBP',
      imageUrl: 'https://shop.example/photo',
      priority: 'low',
      aiAssisted: false
    });
  });

  it('keeps an existing form draft when product lookup supplies new details', () => {
    const form = new FormData();
    form.set('title', 'My chosen name');
    form.set('price', '12.34');
    form.set('notes', 'Large');
    form.set('priority', 'high');
    expect(
      productFormDraft(form, {
        title: 'Shop name',
        price: '99.99',
        imageUrl: '',
        productUrl: 'https://example.com/product',
        aiAssisted: false
      })
    ).toMatchObject({
      title: 'My chosen name',
      price: '12.34',
      notes: 'Large',
      priority: 'high'
    });
  });
});
