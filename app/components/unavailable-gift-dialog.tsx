import { useId, type Ref } from 'react';

export function UnavailableGiftDialog({ dialogRef }: { dialogRef?: Ref<HTMLDialogElement> }) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={dialogRef}
      className="action-dialog action-dialog-compact unavailable-gift-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      data-unavailable-gift-dialog
    >
      <h2 id={titleId}>This gift is no longer available</h2>
      <p id={descriptionId}>
        We couldn’t <span data-unavailable-action /> because it’s no longer visible to you.
      </p>
      <form method="dialog" className="unavailable-gift-dialog-actions">
        <button className="button-primary">Refresh wishlist</button>
      </form>
    </dialog>
  );
}
