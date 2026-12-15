import type { RuntimeEnv } from './context';
import { getFamilyCurrency } from './db/family-settings';
import { consumeProductLookupBudget } from './db/product-lookups';
import {
  createBrowserRunProductRenderer,
  createWorkersAiProductExtractor,
  fetchProductMetadata,
  ProductMetadataError
} from './product-metadata';
import { submittedCurrency } from './wishlist-form-draft';

/** Both native forms and the enhanced lookup must use the currency displayed on the form. */
export async function lookupProduct(
  env: RuntimeEnv,
  memberId: string,
  request: Request,
  form: FormData
) {
  const currency = await getFamilyCurrency(env.DB);
  if (submittedCurrency(form) !== currency) {
    throw new ProductMetadataError(
      'The currency has changed. Refresh the page before looking up a price.'
    );
  }
  await consumeProductLookupBudget(env.DB, memberId);
  return fetchProductMetadata(form.get('productUrl'), new URL(request.url).hostname, {
    currency,
    renderPage: createBrowserRunProductRenderer(env.BROWSER),
    extractWithAi:
      String(env.PRODUCT_AI_ENABLED).toLowerCase() === 'true'
        ? createWorkersAiProductExtractor(env.AI, env.PRODUCT_AI_MODEL)
        : undefined
  });
}
