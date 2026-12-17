import type { FamilyWishlist, WishlistItem } from '../../lib/db/wishlists';
import { formatPrice } from '../../lib/currency';
import type { ProductFormDraft } from '../../lib/wishlist-form-draft';
import { useCallback, useState } from 'react';
import { ClaimControls, ClaimStatus } from './claim-controls';
import { WishMoreActions } from './more-actions';
import { EditWishForm } from '../edit-wish-form';
import { wishlistFormAction, ActionFields } from './form-fields';
import { ItemFields } from './item-fields';
import { RemoveWishForm } from '../remove-wish-form';
import { ActionDialog } from '../action-dialog';
import { WishGiftLabel } from './gift-label';
import { Icon } from '../icon';
import { WishPriorityLabel } from './priority-label';
import { WishTitle } from './wish-title';
import { VisibilityField } from './visibility-field';

function restrictionLabel(item: WishlistItem, recipientName: string): string | null {
  switch (item.visibility) {
    case 'only-creator':
      return 'Only you';
    case 'except-recipient':
      return `Hidden from ${recipientName}`;
    case 'everyone':
      return null;
  }
}

export function WishlistItemRow({
  wishlist,
  currency,
  item,
  eligibleBuyers,
  wasJustEdited,
  initiallyEditing = false,
  initialEditDraft,
  onItemEdited,
  onEditorOpened,
  onRemovalStart,
  onEditError
}: {
  wishlist: FamilyWishlist;
  currency: string;
  item: WishlistItem;
  eligibleBuyers: FamilyWishlist['owner'][];
  wasJustEdited: boolean;
  initiallyEditing?: boolean;
  initialEditDraft?: ProductFormDraft;
  onItemEdited: (itemId: string, form: HTMLFormElement) => void;
  onEditorOpened: () => void;
  onRemovalStart: (itemId: string) => void;
  onEditError: (form: HTMLFormElement) => void;
}) {
  const [editDraft, setEditDraft] = useState(initialEditDraft);
  const formId = `edit-${item.id}`;
  const showEditor = initiallyEditing || Boolean(initialEditDraft);
  const recipientName = wishlist.isOwn ? 'you' : wishlist.owner.displayName;
  const hasClaimControls = !wishlist.isOwn && item.claimVisibility === 'visible';
  const claim = hasClaimControls ? item.claim : null;
  const giftLabel = claim && (claim.state === 'purchased' ? 'bought' : 'reserved');
  const audienceLabel = restrictionLabel(item, wishlist.owner.displayName);
  const handleEditSuccess = useCallback(
    (form: HTMLFormElement) => onItemEdited(item.id, form),
    [item.id, onItemEdited]
  );

  return (
    <li
      data-wish-id={item.id}
      className={[
        'wish-row',
        `wish-row-${item.priority}`,
        hasClaimControls ? 'wish-row-with-claim' : null,
        giftLabel ? `wish-row-${giftLabel}` : null
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={item.imageUrl ? 'wish-content wish-content-with-image' : 'wish-content'}>
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt=""
            width="160"
            height="160"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="wish-image"
          />
        ) : null}

        <div className="wish-overview">
          <div className="wish-copy">
            <div className="wish-heading">
              <WishTitle itemId={item.id} title={item.title} />
              {giftLabel ? <WishGiftLabel state={giftLabel} /> : null}
              <WishPriorityLabel priority={item.priority} />
              {audienceLabel ? (
                <span className="wish-audience">
                  <Icon name={item.visibility === 'only-creator' ? 'lock' : 'eye-off'} />
                  <span>{audienceLabel}</span>
                </span>
              ) : null}
            </div>

            {item.addedBy && (!wishlist.isOwn || !item.addedBy.isViewer) ? (
              <p className="wish-attribution">
                Added by {item.addedBy.isViewer ? 'you' : item.addedBy.displayName}
              </p>
            ) : null}
            {item.notes ? <p className="wish-notes">{item.notes}</p> : null}
            {item.priceAmountMinor !== null && item.priceCurrency ? (
              <p className="wish-price">
                About {formatPrice(item.priceAmountMinor, item.priceCurrency)}
              </p>
            ) : null}
            <ClaimStatus wishlist={wishlist} item={item} eligibleBuyers={eligibleBuyers} />
          </div>
        </div>

        <div className="wish-footer">
          <div className="wish-meta">
            {item.productUrl ? (
              <a href={item.productUrl} target="_blank" rel="noreferrer">
                See where to find it <Icon name="arrow-up-right" />
              </a>
            ) : null}
          </div>
          <ClaimControls wishlist={wishlist} item={item} />
          <span className="edit-saved-status" role="status" aria-live="polite">
            {wasJustEdited ? 'Changes saved.' : ''}
          </span>
          <WishMoreActions initiallyOpen={showEditor}>
            <ActionDialog
              className="edit-panel"
              title="Edit this wish"
              protectDraft
              initiallyOpen={showEditor}
              fallbackHref={`/?list=${encodeURIComponent(wishlist.id)}&edit=${encodeURIComponent(item.id)}#${formId}`}
              onOpen={onEditorOpened}
              onClose={() => setEditDraft(undefined)}
              trigger="Edit this wish"
            >
              {({ close, requestClose, enhanced }) => (
                <EditWishForm
                  id={formId}
                  actionKey={`edit-wish:${item.id}`}
                  method="post"
                  action={wishlistFormAction(wishlist.id)}
                  className="edit-form"
                  onSubmissionError={onEditError}
                  onSuccess={(form) => {
                    close();
                    handleEditSuccess(form);
                  }}
                >
                  {({ error, isPending, submittedIntent }) => {
                    const isSaving = isPending && submittedIntent === 'edit-wish';

                    return (
                      <>
                        <ActionFields wishlistId={wishlist.id} itemId={item.id} />
                        <fieldset className="edit-form-fields" disabled={isPending}>
                          <ItemFields
                            currency={item.priceCurrency ?? currency}
                            draft={editDraft}
                            item={editDraft ? undefined : item}
                            formId={formId}
                            recipientName={recipientName}
                          />
                          {!wishlist.isOwn && item.visibilityControl ? (
                            <VisibilityField
                              key={item.visibility}
                              id={`${formId}-visibility`}
                              wishlist={wishlist}
                              item={item}
                              draft={editDraft?.visibility}
                            />
                          ) : (
                            <input
                              type="hidden"
                              name="previousVisibility"
                              value={item.visibility}
                            />
                          )}
                          <div className="form-actions">
                            <button name="intent" value="edit-wish" className="button-primary">
                              {isSaving ? 'Saving…' : 'Save changes'}
                            </button>
                            {enhanced ? (
                              <button type="button" className="button-quiet" onClick={requestClose}>
                                Cancel
                              </button>
                            ) : null}
                          </div>
                        </fieldset>
                        <p
                          className={
                            error
                              ? 'mutation-submit-status mutation-submit-error'
                              : 'mutation-submit-status'
                          }
                          role={error ? 'alert' : 'status'}
                          aria-live="polite"
                          tabIndex={error ? -1 : undefined}
                        >
                          {error}
                        </p>
                      </>
                    );
                  }}
                </EditWishForm>
              )}
            </ActionDialog>
            <RemoveWishForm
              wishlistId={wishlist.id}
              itemId={item.id}
              title={item.title}
              onRemovalStart={onRemovalStart}
              onRemovalError={onEditError}
            />
          </WishMoreActions>
        </div>
      </div>
    </li>
  );
}
