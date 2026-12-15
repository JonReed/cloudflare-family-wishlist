import { parsePrice, priceDigits, priceInputValue, priceSymbol } from '../currency';

export function parseAttributes(tag: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const attributePattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  for (const match of tag.matchAll(attributePattern)) {
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    attributes.set(name, match[2] ?? match[3] ?? match[4] ?? '');
  }

  return attributes;
}

export function decodeHtmlEntities(value: string): string {
  const namedEntities: Record<string, string> = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"'
  };

  return value.replace(/&(#(?:x[0-9a-f]+|\d+)|[a-z]+);/gi, (entity, name: string) => {
    if (name.startsWith('#')) {
      const isHex = name[1]?.toLowerCase() === 'x';
      const codePoint = Number.parseInt(name.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (Number.isSafeInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }
      return entity;
    }

    return namedEntities[name.toLowerCase()] ?? entity;
  });
}

export function cleanText(value: string): string {
  return decodeHtmlEntities(value).replace(/\s+/g, ' ').trim();
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function valueAsString(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

const currencyCodes = new Set(Intl.supportedValuesOf('currency'));

function matchesCurrency(before: string, after: string, currency: string, target: string) {
  // Check both sides. An explicit code on one side cannot excuse a conflict on the other.
  const codes = [
    /\b([A-Z]{3})\s*\p{Sc}?$/iu.exec(before)?.[1],
    /^\p{Sc}?\s*([A-Z]{3})\b/iu.exec(after)?.[1]
  ]
    .map((code) => code?.toUpperCase())
    .filter((code) => code && currencyCodes.has(code));
  if (codes.some((code) => code !== target)) return false;

  const symbols = [
    /(?:\b[A-Z]{1,2})?\p{Sc}$/u.exec(before)?.[0],
    /^(?:[A-Z]{1,2})?\p{Sc}/u.exec(after)?.[0]
  ].filter(Boolean);
  // Only accept a plain number with explicit metadata. A quantity such as “2 for €30” is not a price.
  if (!symbols.length && !codes.length) return currency === target && !before && !after;
  if (!symbols.length) return true;

  // US$ and CA$ identify different dollars. A bare $ or ¥ needs a matching currency code.
  const symbol = priceSymbol(target, 'symbol');
  if (symbols.some((value) => value !== symbol && value !== priceSymbol(target))) return false;
  return (
    currency === target ||
    codes.includes(target) ||
    (symbol !== '$' && symbol !== '¥' && symbols.includes(symbol))
  );
}

export function normalisePrice(rawPrice: string, rawCurrency: string, target: string): string {
  // Some shops put the decimal fraction in its own element.
  const text = cleanText(rawPrice).replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2');
  const currency = cleanText(rawCurrency).toUpperCase();
  if (!text || (currency && currency !== target)) return '';

  const current = /\b(?:now|current price|our price|sale price)\b\s*:?\s*/i.exec(text);
  const price = current ? text.slice(current.index + current[0].length) : text;
  const match = /\d+(?:[., ]\d+)*/.exec(price);
  if (!match) return '';

  const before = price.slice(0, match.index).trimEnd();
  const after = price.slice(match.index + match[0].length).trimStart();
  if (/[-−]\s*(?:[A-Z]{1,3}\s*)?\p{Sc}?$|[.,]$/iu.test(before) || /^\p{Sc}\s*\d/u.test(after))
    return '';
  if (!matchesCurrency(before, after, currency, target)) return '';

  const digits = priceDigits(target);
  let amount = match[0];
  if (/^\d{1,3}( \d{3})+([.,]\d+)?$/.test(amount)) {
    amount = amount.replace(/ /g, '');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(amount) && (digits !== 3 || amount.includes('.'))) {
    amount = amount.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(amount)) {
    amount = amount.replace(/\./g, '');
  }
  if (digits === 0) amount = amount.replace(/[.,]0{1,2}$/, '');
  const minor = parsePrice(amount, digits);
  return minor === null ? '' : priceInputValue(minor, digits);
}
