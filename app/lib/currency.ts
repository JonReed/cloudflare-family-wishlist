// Share only locale definitions. Each saved wish has its own editor on the page.
const formats = new Map<string, Intl.NumberFormat>();

function priceFormatter(currency: string, currencyDisplay: 'symbol' | 'narrowSymbol' = 'symbol') {
  const key = currency + currencyDisplay;
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency, currencyDisplay });
    formats.set(key, formatter);
  }
  return formatter;
}

export function priceDigits(currency: string): number {
  return priceFormatter(currency).resolvedOptions().maximumFractionDigits ?? 2;
}

export function priceSymbol(
  currency: string,
  display: 'symbol' | 'narrowSymbol' = 'narrowSymbol'
): string {
  const formatter = priceFormatter(currency, display);
  return formatter.formatToParts(0).find((part) => part.type === 'currency')?.value ?? '';
}

export function priceExample(digits: number): string {
  return digits ? (24.5).toFixed(digits) : '25';
}

export function pricePattern(digits: number): string {
  return '(?:0|[1-9][0-9]{0,6})' + (digits ? `(?:[.,][0-9]{1,${digits}})?` : '');
}

/** Parse decimal digits directly so saving a price never rounds a floating-point amount. */
export function parsePrice(value: string, digits: number): number | null {
  if (!new RegExp(`^${pricePattern(digits)}$`).test(value)) return null;
  const [whole, fraction = ''] = value.split(/[.,]/);
  return Number(whole + fraction.padEnd(digits, '0'));
}

export function priceInputValue(amountMinor: number, digits: number): string {
  return (amountMinor / 10 ** digits).toFixed(digits);
}

export function formatPrice(amountMinor: number, currency: string): string {
  const formatter = priceFormatter(currency);
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amountMinor / 10 ** digits);
}
