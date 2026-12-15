import type { FamilyWishlist, WishlistItem } from '../../lib/db/wishlists';
import {
  DEFAULT_ADD_WISH_VISIBILITY,
  visibilityNotice,
  type WishVisibility
} from '../../lib/wish-visibility';
import { Icon } from '../icon';

const visibilityChoices = [DEFAULT_ADD_WISH_VISIBILITY, 'only-creator', 'everyone'] as const;

export function VisibilityField({
  id,
  wishlist,
  item,
  draft
}: {
  id: string;
  wishlist: FamilyWishlist;
  item?: WishlistItem;
  draft?: WishVisibility;
}) {
  const recipient = wishlist.owner.displayName;
  const otherCreator =
    item?.visibilityControl === 'family'
      ? (item.addedBy?.displayName ?? 'the person who added it')
      : undefined;
  const draftVisibility = otherCreator && draft === 'only-creator' ? undefined : draft;
  const guidanceId = `${id}-guidance`;
  const labels: Record<WishVisibility, string> = {
    'only-creator': otherCreator ? `Only ${otherCreator}` : 'Only you',
    'except-recipient': `Family except ${recipient}`,
    everyone: 'Everyone'
  };
  return (
    <div className="wish-visibility-field">
      {item ? <input type="hidden" name="previousVisibility" value={item.visibility} /> : null}
      <div className="wish-visibility-choice">
        <label htmlFor={id} className="form-label">
          Visible to
        </label>
        <div className="wish-visibility-select">
          <select
            id={id}
            name="visibility"
            aria-describedby={guidanceId}
            defaultValue={draftVisibility ?? item?.visibility ?? DEFAULT_ADD_WISH_VISIBILITY}
          >
            {visibilityChoices.map((visibility) => (
              <option
                key={visibility}
                value={visibility}
                disabled={!!otherCreator && visibility === 'only-creator'}
                data-visibility-notice={visibilityNotice(item?.visibility, visibility) ?? undefined}
              >
                {labels[visibility]}
              </option>
            ))}
          </select>
          <Icon name="chevron" />
        </div>
      </div>
      <div id={guidanceId} className="wish-visibility-guidance">
        {otherCreator ? <p>Only {otherCreator} can make this wish private.</p> : null}
        <p>
          <strong>Everyone</strong> includes {recipient} and anyone with a shared link.
        </p>
      </div>
      <label className="wish-visibility-confirmation" data-visibility-confirmation="reveal">
        <input type="checkbox" name="confirmReveal" value="yes" />
        <span>
          I understand that {recipient} and anyone with a sharing link for this list can see this
          wish.
        </span>
      </label>
      {item ? (
        <label className="wish-visibility-confirmation" data-visibility-confirmation="restrict">
          <input type="checkbox" name="confirmRestriction" value="yes" />
          <span>
            I understand that anyone who loses access to this wish will also lose access to any
            reservation they made.
          </span>
        </label>
      ) : null}
    </div>
  );
}
