import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ClientRuntime } from '../app/components/client-runtime';

describe('client runtime', () => {
  it('loads only the nonce-protected display and reservation helpers on public sharing pages', () => {
    const html = renderToStaticMarkup(<ClientRuntime cspNonce="test-nonce" isPublicShare={true} />);

    expect(html).toBe(
      '<script src="/shared-assets/cookie-notice.js" nonce="test-nonce" defer=""></script>' +
        '<script src="/shared-assets/product-pictures.js" nonce="test-nonce" defer=""></script>' +
        '<script src="/shared-assets/wish-titles.js" nonce="test-nonce" defer=""></script>' +
        '<script src="/shared-assets/guest-reservations.js" type="module" nonce="test-nonce"></script>'
    );
    expect(html).not.toContain('/assets/');
  });
});
