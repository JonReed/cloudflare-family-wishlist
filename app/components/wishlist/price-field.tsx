import {
  priceDigits,
  priceExample,
  priceInputValue,
  pricePattern,
  priceSymbol
} from '../../lib/currency';
import type { ProductFormDraft } from '../../lib/wishlist-form-draft';

export function PriceField({
  id,
  currency,
  amountMinor,
  draft,
  lookup
}: {
  id: string;
  currency: string;
  amountMinor?: number | null;
  draft?: ProductFormDraft;
  lookup: boolean;
}) {
  const digits = priceDigits(currency);
  const symbol = priceSymbol(currency);
  const draftPrice = draft?.priceCurrency === currency ? draft.price : '';
  const value = amountMinor != null ? priceInputValue(amountMinor, digits) : draftPrice;

  return (
    <div>
      <label htmlFor={id} className="form-label">
        Rough price ({currency})
      </label>
      <input type="hidden" name="priceCurrency" value={currency} />
      <div className="price-field">
        {symbol.length === 1 ? <span aria-hidden="true">{symbol}</span> : null}
        <input
          key={currency}
          id={id}
          name="price"
          inputMode={digits ? 'decimal' : 'numeric'}
          pattern={pricePattern(digits)}
          maxLength={32}
          defaultValue={value}
          className="form-control"
          placeholder={priceExample(digits)}
          title={`Enter a price in ${currency}, such as ${priceExample(digits)}.`}
          data-product-price={lookup ? '' : undefined}
        />
      </div>
    </div>
  );
}
