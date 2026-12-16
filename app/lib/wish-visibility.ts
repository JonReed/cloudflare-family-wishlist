// Keep this order from smallest to largest audience for restriction checks.
const WISH_VISIBILITIES = ['only-creator', 'except-recipient', 'everyone'] as const;

export type WishVisibility = (typeof WISH_VISIBILITIES)[number];

export const DEFAULT_ADD_WISH_VISIBILITY = 'everyone';
export const WISH_NO_LONGER_VISIBLE = 'That gift is no longer visible to you.';

export function unavailableReservationAction(intent: unknown): string | undefined {
  switch (intent) {
    case 'claim':
    case 'claim-item':
      return 'reserve it';
    case 'bought':
    case 'mark-purchased':
      return 'mark it as bought';
    case 'unbought':
    case 'mark-not-purchased':
      return 'mark it as not bought';
    case 'release':
    case 'unclaim-item':
      return 'cancel your reservation';
  }
}

export function isWishVisibility(value: unknown): value is WishVisibility {
  return WISH_VISIBILITIES.some((visibility) => visibility === value);
}

export function visibilityNotice(previous: WishVisibility | undefined, next: WishVisibility) {
  if (previous === undefined || previous === next) return null;
  if (next === 'everyone') return 'reveal';
  if (WISH_VISIBILITIES.indexOf(next) < WISH_VISIBILITIES.indexOf(previous)) {
    return 'restrict';
  }
  return null;
}
