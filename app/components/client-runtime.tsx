import { useEffect } from 'react';
import { Scripts } from 'react-router';

const enhancementScripts = [
  '/shared-assets/cookie-notice.js',
  '/shared-assets/product-pictures.js',
  '/shared-assets/wish-titles.js',
  '/product-import.js',
  '/bookmarklet.js',
  '/family-members.js',
  '/share-links.js',
  '/pwa-install.js'
] as const;

export function ClientRuntime({
  cspNonce,
  isPublicShare
}: {
  cspNonce: string;
  isPublicShare: boolean;
}) {
  useEffect(() => {
    if (isPublicShare) return;

    // These older, dependency-free helpers can touch form markup. Loading them
    // after hydration keeps them available while React adopts the server HTML.
    for (const source of enhancementScripts) {
      if (document.querySelector(`script[data-wishlist-enhancement="${source}"]`)) continue;

      const script = document.createElement('script');
      script.src = source;
      if (source === '/product-import.js') script.type = 'module';
      script.nonce = cspNonce;
      script.async = false;
      script.dataset.wishlistEnhancement = source;
      document.body.appendChild(script);
    }
  }, [cspNonce, isPublicShare]);

  if (isPublicShare) {
    return (
      <>
        <script src="/shared-assets/cookie-notice.js" nonce={cspNonce} defer />
        <script src="/shared-assets/product-pictures.js" nonce={cspNonce} defer />
        <script src="/shared-assets/wish-titles.js" nonce={cspNonce} defer />
        <script src="/shared-assets/guest-reservations.js" type="module" nonce={cspNonce} />
      </>
    );
  }

  return <Scripts nonce={cspNonce} />;
}
