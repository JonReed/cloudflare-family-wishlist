import {
  data,
  Form,
  redirect,
  useNavigation,
  type ShouldRevalidateFunctionArgs
} from 'react-router';

import { DefaultAddWishSubmit } from '../components/wishlist/form-fields';
import { Dropdown } from '../components/dropdown';
import { priorityOptions } from '../components/wishlist/item-fields';
import { PriceField } from '../components/wishlist/price-field';
import { VisibilityField } from '../components/wishlist/visibility-field';
import { ProductImageField } from '../components/product-image-field';
import { SiteFooter } from '../components/site-footer';
import { SiteHeader } from '../components/site-header';
import { cloudflareContext, identityContext, organiserEmailForRequest } from '../lib/context';
import { getFamilyCurrency } from '../lib/db/family-settings';
import { ensureMemberForEmail } from '../lib/db/members';
import { lookupProduct } from '../lib/product-lookup';
import { ProductLookupRateLimitError } from '../lib/db/product-lookups';
import { ProductDiagnostics } from '../components/product-diagnostics';
import {
  createWishlistItems,
  listWishlistChoices,
  WishlistCurrencyChangedError,
  WishlistInputError
} from '../lib/db/wishlists';
import {
  itemInput,
  productFormDraft,
  submittedWishDraft,
  type ProductFormDraft
} from '../lib/wishlist-form-draft';
import { normaliseProductUrl } from '../lib/product-url';
import { ProductMetadataError } from '../lib/product-metadata';

import type { Route } from './+types/add';

export function meta() {
  return [
    { title: 'Add a wish · Family Wishlist' },
    {
      name: 'description',
      content: 'Add something you found online to one or more family wishlists.'
    }
  ];
}

function blankProduct(productUrl: string, currency: string): ProductFormDraft {
  return {
    productUrl,
    title: '',
    price: '',
    priceCurrency: currency,
    imageUrl: '',
    aiAssisted: false,
    notes: '',
    priority: 'normal'
  };
}

function selectedWishlistIds(formData: FormData): string[] {
  return formData
    .getAll('targetWishlistIds')
    .map((wishlistId) => (typeof wishlistId === 'string' ? wishlistId : ''));
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const identity = context.get(identityContext);
  const member = await ensureMemberForEmail(
    env.DB,
    identity.email,
    organiserEmailForRequest(env, identity.email)
  );
  const [wishlists, currency] = await Promise.all([
    listWishlistChoices(env.DB, member.id),
    getFamilyCurrency(env.DB)
  ]);
  const sharedUrl = new URL(request.url).searchParams.get('url') ?? '';
  const productUrl = normaliseProductUrl(sharedUrl);

  // External lookups begin after hydration through /product-details. Rendering
  // the form must never wait for the shop, Browser Run or AI enrichment.
  return {
    member,
    currency,
    wishlists,
    product: blankProduct(productUrl ?? '', currency),
    fetchError:
      sharedUrl && !productUrl ? 'Use a web link beginning with http:// or https://.' : null
  };
}

// A conflict must fetch the new currency so the draft can be corrected without a page refresh.
export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate
}: ShouldRevalidateFunctionArgs) {
  return actionStatus === 409 || defaultShouldRevalidate;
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
  // Older /add tabs promised that copies on other people's lists would stay private.
  // Preserve that choice through lookups and failed submissions as well as saves.
  if (!formData.has('visibility')) formData.set('visibility', 'only-creator');
  const wishlistIds = selectedWishlistIds(formData);
  const intents = formData.getAll('intent');
  const intent = intents.length === 1 ? intents[0] : null;

  if (intent === 'fetch-product') {
    try {
      const product = await lookupProduct(env, member.id, request, formData);

      return {
        draft: productFormDraft(formData, product),
        selectedWishlistIds: wishlistIds,
        fetchError: null
      };
    } catch (error) {
      if (!(
        error instanceof ProductMetadataError || error instanceof ProductLookupRateLimitError
      )) {
        throw error;
      }

      return {
        draft: submittedWishDraft(formData),
        selectedWishlistIds: wishlistIds,
        fetchError: error.message,
        diagnostics: error instanceof ProductMetadataError ? error.diagnostics : undefined
      };
    }
  }

  try {
    if (intent !== 'add-wish') {
      throw new WishlistInputError('Choose whether to fill in the details or add the wish.');
    }
    const choices = formData.getAll('visibility');
    if (choices.length !== 1) throw new WishlistInputError('Choose who can see this wish.');
    await createWishlistItems(
      env.DB,
      member.id,
      wishlistIds,
      { ...itemInput(formData), visibility: choices[0] },
      'other-lists'
    );
    const firstWishlistId = wishlistIds.find((value): value is string => typeof value === 'string');

    return redirect(
      firstWishlistId ? `/?list=${encodeURIComponent(firstWishlistId)}#wishlist` : '/#wishlist'
    );
  } catch (error) {
    if (error instanceof WishlistInputError) {
      return data(
        {
          error: error.message,
          draft: submittedWishDraft(formData),
          selectedWishlistIds: wishlistIds
        },
        { status: error instanceof WishlistCurrencyChangedError ? 409 : 400 }
      );
    }

    throw error;
  }
}

export default function AddWish({ loaderData, actionData }: Route.ComponentProps) {
  const { member, wishlists, product, fetchError } = loaderData;
  const draft = actionData?.draft ?? product;
  const selectedWishlistIds = new Set(actionData?.selectedWishlistIds ?? []);
  const actionError = actionData && 'error' in actionData ? actionData.error : null;
  const actionFetchError =
    actionData && 'fetchError' in actionData ? actionData.fetchError : undefined;
  const productFetchError = actionFetchError === undefined ? fetchError : actionFetchError;
  const productFetchStatus =
    actionData && 'fetchError' in actionData && !actionData.fetchError
      ? draft.aiAssisted
        ? 'We found some details with a little AI help. Check them before adding.'
        : 'We found some details. Check them before adding.'
      : '';
  const navigation = useNavigation();
  const isSaving = navigation.state === 'submitting';

  return (
    <div className="site-shell">
      <SiteHeader member={member} current="add-from-anywhere" />

      <main className="profile-main page-wrap">
        <section className="profile-sheet" aria-labelledby="add-wish-title">
          <div className="profile-heading">
            <p className="profile-kicker">Found something lovely?</p>
            <h1 id="add-wish-title">Add it to a wishlist</h1>
            <p>Check one or more family lists, tidy up the details, then save it for later.</p>
          </div>

          <Form
            method="post"
            className="profile-form mt-10"
            data-product-import-form
            data-product-auto-fetch={!actionData && product.productUrl ? 'true' : undefined}
          >
            <DefaultAddWishSubmit disabled={isSaving} />
            {actionError ? (
              <div role="alert" className="form-alert profile-alert">
                <strong>Sorry, that didn’t work.</strong> {actionError}
              </div>
            ) : null}

            <div className="product-fetching-panel" data-product-fetching hidden>
              <span className="product-fetching-spinner" aria-hidden="true" />
              <div>
                <strong>Fetching product details…</strong>
                <p>You can add notes, choose a priority and pick wishlists while we look.</p>
                <button type="button" className="button-quiet" data-product-fetch-cancel>
                  Enter details myself
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="bookmarklet-product-url" className="form-label">
                Product link
              </label>
              <div className="product-link-field">
                <input
                  id="bookmarklet-product-url"
                  name="productUrl"
                  type="url"
                  maxLength={2048}
                  defaultValue={draft.productUrl}
                  className="form-control"
                  placeholder="Paste the shop or product link"
                  data-product-url=""
                />
                <button
                  name="intent"
                  value="fetch-product"
                  className="button-secondary product-fetch-button"
                  formNoValidate
                  data-product-fetch
                >
                  Fill from link
                </button>
              </div>
              <p
                className={
                  productFetchError
                    ? 'product-fetch-status product-fetch-error'
                    : 'product-fetch-status'
                }
                role="status"
                aria-live="polite"
                data-product-status
              >
                {productFetchError ?? productFetchStatus}
              </p>
              <ProductDiagnostics
                diagnostics={
                  productFetchError
                    ? actionData && 'diagnostics' in actionData
                      ? actionData.diagnostics
                      : undefined
                    : undefined
                }
              />
            </div>

            <div>
              <label htmlFor="bookmarklet-title" className="form-label">
                What is it? <span aria-hidden="true">*</span>
              </label>
              <input
                id="bookmarklet-title"
                name="title"
                required
                maxLength={160}
                defaultValue={draft.title}
                className="form-control"
                placeholder="A book, cosy socks, the good chocolate…"
                data-product-title=""
              />
            </div>

            <ProductImageField formId="bookmarklet" defaultValue={draft.imageUrl} />

            <div>
              <label htmlFor="bookmarklet-notes" className="form-label">
                Anything else to know?
              </label>
              <textarea
                id="bookmarklet-notes"
                name="notes"
                rows={3}
                maxLength={2000}
                defaultValue={draft.notes}
                className="form-control resize-y"
                placeholder="Colour, size, edition, or anything else worth knowing"
              />
            </div>

            <div className="form-split">
              <PriceField
                id="bookmarklet-price"
                currency={loaderData.currency}
                draft={draft}
                lookup
              />
              <div>
                <Dropdown
                  label="How much is it wanted?"
                  id="bookmarklet-priority"
                  name="priority"
                  defaultValue={draft.priority}
                  options={priorityOptions}
                />
              </div>
            </div>

            <fieldset className="wishlist-targets border border-[color:var(--line)] bg-[color:var(--warm-white)] p-5">
              <legend className="px-2 text-sm font-extrabold">Whose lists should it go on?</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {wishlists.map((wishlist) => (
                  <label
                    key={wishlist.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-black/10 py-3"
                  >
                    <input
                      type="checkbox"
                      name="targetWishlistIds"
                      data-list={wishlist.isOwn ? 'own' : 'other'}
                      value={wishlist.id}
                      defaultChecked={
                        actionData
                          ? selectedWishlistIds.has(wishlist.id)
                          : wishlist.owner.id === member.id
                      }
                      className="size-5 accent-[color:var(--leaf)]"
                    />
                    <span className="font-bold">
                      {wishlist.owner.displayName}
                      {wishlist.isOwn ? ' (you)' : ''}
                    </span>
                  </label>
                ))}
              </div>
              <VisibilityField id="bookmarklet-visibility" draft={draft.visibility} />
            </fieldset>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                name="intent"
                value="add-wish"
                className="button-primary"
                disabled={isSaving}
              >
                {isSaving ? 'Adding…' : 'Add to selected lists'}
              </button>
              <a href="/" className="button-quiet">
                Cancel
              </a>
            </div>
          </Form>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
