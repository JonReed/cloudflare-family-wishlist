/* global window */

export function showUnavailableGiftDialog(dialog, requestedAction, anchor, refresh) {
  if (typeof dialog.showModal !== 'function' || dialog.open) return;
  const description = dialog.querySelector('[data-unavailable-action]');
  if (!description) return;

  description.textContent = requestedAction;
  const anchorPosition = anchor.getBoundingClientRect();
  dialog.dataset.placement = anchorPosition.top < window.innerHeight / 2 ? 'bottom' : 'top';
  const { scrollX, scrollY } = window;

  function dismissFromBackdrop(event) {
    if (event.target !== dialog) return;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX > right ||
      event.clientY < top ||
      event.clientY > bottom
    ) {
      dialog.close();
    }
  }

  dialog.addEventListener('click', dismissFromBackdrop);
  dialog.addEventListener(
    'close',
    () => {
      dialog.removeEventListener('click', dismissFromBackdrop);
      void refresh().then(() => {
        window.requestAnimationFrame(() => {
          window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
        });
      });
    },
    { once: true }
  );
  dialog.showModal();
}
