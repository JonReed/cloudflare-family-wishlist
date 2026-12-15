import { fillMissingProductDraft } from './product-draft';
import type { ItemInput } from './db/wishlists';
import type { ProductMetadata } from './product-metadata';
import { isWishVisibility, type WishVisibility } from './wish-visibility';

export type ProductFormDraft = ProductMetadata & {
  priceCurrency: string;
  notes: string;
  priority: 'low' | 'normal' | 'high';
  visibility?: WishVisibility;
};

export function submittedCurrency(formData: FormData): string {
  // Forms opened before household currency settings always showed pounds.
  const values = formData.getAll('priceCurrency');
  if (values.length === 0) return 'GBP';
  const [code] = values;
  return values.length === 1 && typeof code === 'string' && code.length === 3 ? code : '';
}

export function itemInput(formData: FormData): ItemInput {
  return {
    title: formData.get('title'),
    notes: formData.get('notes'),
    productUrl: formData.get('productUrl'),
    imageUrl: formData.get('imageUrl'),
    price: formData.get('price'),
    priceCurrency: submittedCurrency(formData),
    priority: formData.get('priority')
  };
}

function boundedDraftValue(formData: FormData, name: string, maxLength: number): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function isDraftPriority(value: string): value is ProductFormDraft['priority'] {
  return value === 'low' || value === 'normal' || value === 'high';
}

export function submittedWishDraft(formData: FormData): ProductFormDraft {
  const priority = boundedDraftValue(formData, 'priority', 16);
  const visibility = formData.get('visibility');
  return {
    priceCurrency: submittedCurrency(formData),
    productUrl: boundedDraftValue(formData, 'productUrl', 2048),
    title: boundedDraftValue(formData, 'title', 160),
    price: boundedDraftValue(formData, 'price', 32),
    ...(isWishVisibility(visibility) ? { visibility } : {}),
    imageUrl: boundedDraftValue(formData, 'imageUrl', 2048),
    notes: boundedDraftValue(formData, 'notes', 2000),
    priority: isDraftPriority(priority) ? priority : 'normal',
    aiAssisted: false
  };
}

export function productFormDraft(formData: FormData, product: ProductMetadata): ProductFormDraft {
  return fillMissingProductDraft(submittedWishDraft(formData), product);
}
