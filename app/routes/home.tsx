import type { Route } from './+types/home';
import { cloudflareContext, identityContext, organiserEmailForRequest } from '../lib/context';
import { ensureMemberForEmail } from '../lib/db/members';
import {
  listFamilyWishlists,
  listGuestClaimBuyers,
  WishNoLongerVisibleError,
  WishlistInputError,
  type ItemInput,
  createWishlistItem,
  updateWishlistItem,
  deleteWishlistItem,
  claimWishlistItem,
  assignGuestClaim,
  releaseGuestClaim,
  setOwnClaimState,
  unclaimWishlistItem
} from '../lib/db/wishlists';
import { consumeProductLookupBudget, ProductLookupRateLimitError } from '../lib/db/product-lookups';
import {
  fetchProductMetadata,
  createBrowserRunProductRenderer,
  createWorkersAiProductExtractor,
  ProductMetadataError
} from '../lib/product-metadata';
import { productFormDraft, submittedWishDraft } from '../lib/wishlist-form-draft';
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
  const wishlists = await listFamilyWishlists(env.DB, member.id);
  const requestedWishlistId = new URL(request.url).searchParams.get('list');
  const activeWishlist =
    wishlists.find((wishlist) => wishlist.id === requestedWishlistId) ?? wishlists[0] ?? null;
  const eligibleBuyers =
    member.role === 'admin' &&
    activeWishlist &&
    !activeWishlist.isOwn &&
    activeWishlist.items.some(
      (item) => item.claimVisibility === 'visible' && item.claim?.guestReservedAt
    )
      ? await listGuestClaimBuyers(env.DB, member.id, activeWishlist.id)
      : [];
  return { member, wishlists, activeWishlist, eligibleBuyers };
}

function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  if (typeof value !== 'string') {
    throw new WishlistInputError('This page is out of date. Refresh it and try again.');
  }

  return value;
}

function itemInput(formData: FormData): ItemInput {
  return {
    title: formData.get('title'),
    notes: formData.get('notes'),
    productUrl: formData.get('productUrl'),
    imageUrl: formData.get('imageUrl'),
    price: formData.get('price'),
    priority: formData.get('priority'),
    visibility: formData.get('visibility'),
    previousVisibility: formData.get('previousVisibility'),
    confirmReveal: formData.get('confirmReveal'),
    confirmRestriction: formData.get('confirmRestriction')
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
        const productUrl = formData.get('productUrl');

        try {
          await consumeProductLookupBudget(env.DB, member.id);
          const product = await fetchProductMetadata(productUrl, new URL(request.url).hostname, {
            renderPage: createBrowserRunProductRenderer(env.BROWSER),
            extractWithAi:
              String(env.PRODUCT_AI_ENABLED).toLowerCase() === 'true'
                ? createWorkersAiProductExtractor(env.AI, env.PRODUCT_AI_MODEL)
                : undefined
          });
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
      case 'add-item':
        await createWishlistItem(env.DB, member.id, wishlistId, itemInput(formData));
        if (formData.get('enhancedAdd') === 'true') {
          return { wishlistId, updated: 'add' as const };
        }
        break;
      case 'edit-item': {
        const itemId = formString(formData, 'itemId');
        await updateWishlistItem(env.DB, member.id, itemId, itemInput(formData));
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
        if (intent === 'add-item' && formData.get('enhancedAdd') !== 'true') {
          return { error: error.message, wishlistId, draft: submittedWishDraft(formData) };
        }
        const itemId = formData.get('itemId');
        if (
          intent === 'edit-item' &&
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
  const { member, wishlists, activeWishlist, eligibleBuyers } = loaderData;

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
                wishlist={activeWishlist}
                eligibleBuyers={eligibleBuyers}
                failedEdit={
                  actionData &&
                  'failedEdit' in actionData &&
                  actionData.wishlistId === activeWishlist.id
                    ? actionData.failedEdit
                    : undefined
                }
              />
              <AddWishPanel wishlist={activeWishlist} actionData={actionData} />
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
