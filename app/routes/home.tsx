import type { Route } from './+types/home';
import { cloudflareContext, identityContext, organiserEmailForRequest } from '../lib/context';
import { getFamilyCurrency } from '../lib/db/family-settings';
import { ensureMemberForEmail } from '../lib/db/members';
import {
  getWishlistPage,
  listGuestClaimBuyers,
  WishNoLongerVisibleError,
  WishlistInputError,
  createWishlistItem,
  updateWishlistItem,
  deleteWishlistItem,
  claimWishlistItem,
  assignGuestClaim,
  releaseGuestClaim,
  setOwnClaimState,
  unclaimWishlistItem
} from '../lib/db/wishlists';
import { lookupProduct } from '../lib/product-lookup';
import { ProductLookupRateLimitError } from '../lib/db/product-lookups';
import { ProductMetadataError } from '../lib/product-metadata';
import { itemInput, productFormDraft, submittedWishDraft } from '../lib/wishlist-form-draft';
import { unavailableReservationAction } from '../lib/wish-visibility';
import { data, redirect } from 'react-router';
import { SiteHeader } from '../components/site-header';
import { WishlistTags } from '../components/wishlist-tags';
import { WishlistSheet } from '../components/wishlist/sheet';
import { AddWishPanel } from '../components/wishlist/add-panel';
import { SiteFooter } from '../components/site-footer';

export function meta() {
  return [
    { title: 'Family Wishlist' },
    {
      name: 'description',
      content: 'Share wishlists with your family without spoiling the surprise.'
    }
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const identity = context.get(identityContext);
  const member = await ensureMemberForEmail(
    env.DB,
    identity.email,
    organiserEmailForRequest(env, identity.email)
  );
  const params = new URL(request.url).searchParams;
  const [{ wishlists, activeWishlist }, currency] = await Promise.all([
    getWishlistPage(env.DB, member, params.get('list')),
    getFamilyCurrency(env.DB)
  ]);
  const editId = params.get('edit');
  const editingItemId =
    editId && activeWishlist?.items.some((item) => item.id === editId) ? editId : undefined;
  const eligibleBuyers =
    member.role === 'admin' &&
    activeWishlist &&
    !activeWishlist.isOwn &&
    activeWishlist.items.some(
      (item) => item.claimVisibility === 'visible' && item.claim?.guestReservedAt
    )
      ? await listGuestClaimBuyers(env.DB, member.id, activeWishlist.id)
      : [];
  return { member, wishlists, activeWishlist, eligibleBuyers, currency, editingItemId };
}

function formString(formData: FormData, name: string): string {
  const values = formData.getAll(name);
  const [value] = values;
  if (values.length !== 1 || typeof value !== 'string') {
    throw new WishlistInputError('This page is out of date. Refresh it and try again.');
  }

  return value;
}

function wishInput(formData: FormData) {
  const optional = (name: string) => (formData.has(name) ? formString(formData, name) : null);
  return {
    ...itemInput(formData),
    visibility: optional('visibility'),
    previousVisibility: optional('previousVisibility'),
    confirmReveal: optional('confirmReveal'),
    confirmRestriction: optional('confirmRestriction')
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cloudflareContext);
  const identity = context.get(identityContext);
  const member = await ensureMemberForEmail(
    env.DB,
    identity.email,
    organiserEmailForRequest(env, identity.email)
  );

  const formData = await request.formData();
  try {
    const intent = formString(formData, 'intent');
    const wishlistId = formString(formData, 'wishlistId');

    switch (intent) {
      case 'fetch-product': {
        try {
          const product = await lookupProduct(env, member.id, request, formData);
          return { wishlistId, product: productFormDraft(formData, product), fetchError: null };
        } catch (error) {
          if (!(
            error instanceof ProductMetadataError || error instanceof ProductLookupRateLimitError
          )) {
            throw error;
          }

          return {
            wishlistId,
            product: submittedWishDraft(formData),
            fetchError: error.message,
            diagnostics: error instanceof ProductMetadataError ? error.diagnostics : undefined
          };
        }
      }
      // New intent names let a previous Worker reject forms with audience choices.
      case 'add-wish':
        await createWishlistItem(env.DB, member.id, wishlistId, wishInput(formData));
        if (formData.get('enhancedAdd') === 'true') {
          return { wishlistId, updated: 'add' as const };
        }
        break;
      case 'edit-wish': {
        const itemId = formString(formData, 'itemId');
        await updateWishlistItem(env.DB, member.id, itemId, wishInput(formData));
        if (formData.get('enhancedEdit') === 'true') {
          return { wishlistId, itemId, updated: 'edit' as const };
        }
        break;
      }
      case 'delete-item': {
        const itemId = formString(formData, 'itemId');
        await deleteWishlistItem(env.DB, member.id, itemId);
        if (formData.get('enhancedEdit') === 'true') {
          return { wishlistId, itemId, updated: 'delete' as const };
        }
        break;
      }
      case 'claim-item':
        await claimWishlistItem(env.DB, member.id, formString(formData, 'itemId'));
        return { wishlistId, updated: 'claim' as const };
      case 'mark-purchased':
        await setOwnClaimState(env.DB, member.id, formString(formData, 'itemId'), 'purchased');
        return { wishlistId, updated: 'purchase' as const };
      case 'mark-not-purchased':
        await setOwnClaimState(env.DB, member.id, formString(formData, 'itemId'), 'claimed');
        return { wishlistId, updated: 'purchase' as const };
      case 'release-guest':
        await releaseGuestClaim(env.DB, member.id, formString(formData, 'itemId'));
        return { wishlistId, updated: 'unclaim' as const };
      case 'assign-guest':
        await assignGuestClaim(
          env.DB,
          member.id,
          wishlistId,
          formString(formData, 'itemId'),
          formString(formData, 'buyerId'),
          formString(formData, 'guestReservedAt')
        );
        return { wishlistId, updated: 'claim' as const };
      case 'unclaim-item':
        await unclaimWishlistItem(env.DB, member.id, formString(formData, 'itemId'));
        return { wishlistId, updated: 'unclaim' as const };
      case 'create-share-link':
        return redirect(`/family?list=${encodeURIComponent(wishlistId)}#family-sharing`);
      default:
        throw new WishlistInputError(
          'We couldn’t work out what to do. Refresh the page and try again.'
        );
    }

    return redirect(`/?list=${encodeURIComponent(wishlistId)}#wishlist`);
  } catch (error) {
    if (error instanceof WishNoLongerVisibleError) {
      const unavailableAction = unavailableReservationAction(formData.get('intent'));
      return data({ error: error.message, unavailableAction }, { status: 409 });
    }
    if (error instanceof WishlistInputError) {
      const wishlistId = formData.get('wishlistId');
      const intent = formData.get('intent');
      if (typeof wishlistId === 'string') {
        if (intent === 'add-wish' && formData.get('enhancedAdd') !== 'true') {
          return { error: error.message, wishlistId, draft: submittedWishDraft(formData) };
        }
        const itemId = formData.get('itemId');
        if (
          intent === 'edit-wish' &&
          typeof itemId === 'string' &&
          formData.get('enhancedEdit') !== 'true'
        ) {
          return {
            error: error.message,
            wishlistId,
            failedEdit: { itemId, draft: submittedWishDraft(formData) }
          };
        }
      }
      return { error: error.message };
    }

    throw error;
  }
}

export default function Home({ loaderData, actionData }: Route.ComponentProps) {
  const { member, wishlists, activeWishlist, eligibleBuyers, currency } = loaderData;

  return (
    <div className="site-shell">
      <SiteHeader member={member} current="wishlists" />

      <main>
        <section className="parcel-hero family-board page-wrap" aria-labelledby="page-title">
          <h1 id="page-title" className="sr-only">
            Family wishlists
          </h1>
          <WishlistTags
            wishlists={wishlists.map((wishlist) => ({
              id: wishlist.id,
              displayName: wishlist.owner.displayName,
              to: `/?list=${encodeURIComponent(wishlist.id)}`,
              isOwn: wishlist.isOwn
            }))}
            ariaLabel="Choose a family wishlist"
            activeWishlistId={activeWishlist?.id}
            preventScrollReset
          />
        </section>

        <div className="content-wrap page-wrap">
          {actionData && 'error' in actionData ? (
            <div role="alert" className="form-alert">
              <strong>Sorry, that didn’t work.</strong> {actionData.error}
            </div>
          ) : null}

          {activeWishlist ? (
            <div className="wishlist-workspace">
              <WishlistSheet
                key={activeWishlist.id}
                currency={currency}
                wishlist={activeWishlist}
                eligibleBuyers={eligibleBuyers}
                editingItemId={loaderData.editingItemId}
                failedEdit={
                  actionData &&
                  'failedEdit' in actionData &&
                  actionData.wishlistId === activeWishlist.id
                    ? actionData.failedEdit
                    : undefined
                }
              />
              <AddWishPanel currency={currency} wishlist={activeWishlist} actionData={actionData} />
            </div>
          ) : (
            <section className="wishlist-sheet no-lists">
              <h2>Your wishlist is nearly ready</h2>
              <p>Refresh the page in a moment and it should appear.</p>
            </section>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
