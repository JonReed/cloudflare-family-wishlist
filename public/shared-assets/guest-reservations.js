/* global document, DOMParser, fetch, FormData, HTMLFormElement, URL, URLSearchParams, window */

import { showUnavailableGiftDialog } from './unavailable-gift-dialog.js';

const mainSelector = '.public-share-main';
const dialog = document.querySelector('[data-unavailable-gift-dialog]');

function reportError() {
  const main = document.querySelector(mainSelector);
  if (!main) return;
  const alert = main.querySelector('.form-alert') ?? document.createElement('p');
  alert.className = 'form-alert';
  alert.setAttribute('role', 'alert');
  alert.textContent = 'We couldn’t update the wishlist. Please refresh the page and try again.';
  main.prepend(alert);
}

async function readList(response) {
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  return page.querySelector(mainSelector);
}

function updateList(main) {
  if (!main) {
    window.location.reload();
    return;
  }
  document.querySelector(mainSelector)?.replaceWith(main);
}

async function refreshWishlist() {
  try {
    updateList(await readList(await fetch(window.location.pathname + window.location.search)));
  } catch {
    reportError();
  }
}

async function submitReservation(form, submitter) {
  form.setAttribute('aria-busy', 'true');
  try {
    const fields = new FormData(form, submitter);
    const response = await fetch(form.action, {
      method: 'POST',
      body: new URLSearchParams(fields)
    });
    const main = await readList(response);
    const unavailableAction = main
      ?.querySelector('[data-unavailable-action-notice]')
      ?.getAttribute('data-unavailable-action-notice');
    if (response.status === 409 && unavailableAction) {
      showUnavailableGiftDialog(dialog, unavailableAction, submitter ?? form, refreshWishlist);
    } else {
      updateList(main);
      if (response.redirected && response.ok) {
        const destination = new URL(response.url);
        destination.hash = `wish-${fields.get('itemId')}`;
        window.location.assign(destination);
      }
    }
  } catch {
    reportError();
  } finally {
    form.removeAttribute('aria-busy');
  }
}

if (typeof dialog?.showModal === 'function') {
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-guest-reservation')) return;
    event.preventDefault();
    if (form.hasAttribute('aria-busy')) return;
    void submitReservation(form, event.submitter);
  });
}
