# Architecture

## Goals

The architecture gives each family a secure, private and straightforward deployment that fits
comfortably within Cloudflare's free allowances. Workers, D1 and Access provide the complete runtime,
data and identity foundation in one coherent platform.

The product rules that shape this architecture are recorded in [PRODUCT.md](PRODUCT.md).

## System shape

```text
Family member
    |
    v
Cloudflare Access
exact email allow-list + emailed one-time PIN
    |
    v  Cf-Access-Jwt-Assertion
Cloudflare Worker (workers/app.ts)
JWT verification + security headers + React Router request handler
    |
    +--> loader/action (app/routes/home.tsx)
    |       |
    |       +--> member provisioning (app/lib/db/members.ts)
    |       +--> wishlist service (app/lib/db/wishlists.ts)
    |       +--> bounded public-page metadata fetch (app/lib/product-metadata.ts)
    |                  |
    |                  +--> rendered-page completion (Browser Run)
    |                  |
    |                  +--> cleaned product-detail enrichment (Workers AI)
    |
    +--> family sharing and organiser-only admission (app/routes/family.tsx)
            |
            +--> exact-email policy creation (Cloudflare Access API)
    |
    v
Cloudflare D1
members, pending family invitations, wishlists, items and private claims
```

Cloudflare Access is the outer admission boundary. The Worker independently validates the Access JWT
signature, issuer, application audience, expiry and required identity claims before trusting the
email, giving every production request two complementary identity checks.

Revocable viewing links use a deliberately configured, path-specific Access Bypass. The Worker
independently recognises GET/HEAD on the static `/shared/cookies` page and exact `/shared/<secret>` list paths, plus POST on
the exact list path for guest reservations. Neighbouring paths and all other mutations require Access. More-specific Access
paths also expose the compiled stylesheet, gift-tag decoration and small cookie-notice, picture-failure and expandable-title helpers under `/shared-assets/*`,
plus the favicon needed to render that public page. Authenticated JavaScript bundles, the web manifest and install icons remain
behind Access.

Before creating a viewing token, the authenticated action calls
`ensurePublicSharingAccess()` with the request hostname. It lists every Access application, accepts
only the deterministic application containing exactly those three public destinations and one
Everyone Bypass policy, or creates that exact application. Configuration drift fails closed before
D1 changes. The setup command calls the same function, so installation preflight and runtime
enforcement cannot disagree.

## Request lifecycle

1. Access rejects identities outside the deployment's exact email allow-list and handles the OTP UI.
2. `workers/app.ts` verifies the Access assertion and builds an immutable request context containing
   the verified identity and D1 binding.
3. A route calls `ensureMemberForEmail()`. It resolves the existing member/list by verified email and
   records `first_signed_in_at` once, preserving wishes added before login. Only the email in
   `INITIAL_ORGANISER_EMAIL` can bootstrap the first admin. Subsequent member/list pairs are created
   atomically when their exact-email invitation is activated after Access succeeds; unique constraints
   also preserve the legacy first-request path and concurrent-login safety.
4. Home batches the enabled list directory with the wishes visible on the list selected by `?list=`.
   The viewer's own list comes first and opens by default, including for invalid or removed lists.
   The `/add` picker needs only the directory. Neither picker receives wishes or reservations.
5. Forms post an explicit intent to an action. Before authentication or routing, the Worker requires
   a non-opaque `Origin` that exactly matches the request origin and reads at most 32 KiB of supported
   form data. React Router repeats its own origin check before the action validates the request shape
   and invokes a service mutation. Small actions can return data for automatic loader revalidation;
   larger form journeys redirect. Without JavaScript, both paths remain ordinary document form
   submissions. The add form can instead request an editable draft from a product link without
   creating an item.
6. `/share-target` extracts a validated web link from Android share parameters and redirects to
   `/add?url=`. That add route is also the landing route for the iPhone/iPad Share Sheet Shortcut,
   copied links and the desktop bookmarklet. It immediately renders the shared URL and all family list
   choices. After hydration, the product helper requests details through `/product-details`, filling
   empty fields. During lookup, product fields and saving are disabled; notes, priority and wishlist
   choices remain editable. **Enter details myself** cancels the lookup and ignores late results.
   Completion or failure unlocks the product fields. Without JavaScript, **Fill from
   link** performs the lookup through the ordinary form action. Saving inserts one independent item
   per selected list with a guarded D1 statement.
7. The Worker adds private caching, CSP and other defensive response headers to every response.
8. A shared-list request skips identity validation only when its method and path exactly
   match the public route boundary. It hashes the URL secret and runs a separate D1 query that
   returns availability and only the current sharing link’s own reservation state. It includes validated
   public HTTPS picture addresses for the selected lists; browsers load these directly without
   further Worker or D1 requests. Guest reservation submissions check that the link still covers an
   enabled list without loading its wishes. The write checks the link, item and audience again.

**Manage** reuses one directory for the sharing form and active links within each request.
Only the organiser loads the combined settings and the batched family roster.

The organiser-only admission intents in `/family` are the flows that change the Access admission boundary. The action
validates the organiser role and proposed name/email and writes a non-admitting `pending` invitation
before creating a single exact-email application policy through Cloudflare's API. It marks the row
`active` only after Cloudflare succeeds. If activation fails, it attempts to delete the policy; a
failed rollback is retained as `cleanup_required` with the policy ID. Neither `pending` nor
`cleanup_required` can provision a member, so Access and D1 failures remain fail-closed. The API token
is a Worker secret and is never returned to loaders, HTML or logs.

The **Manage** page exposes interrupted `pending` and `cleanup_required` invitations to the organiser.
Repair first obtains a pagination-verified complete list of the application's Access policies and
reuses only one exact policy-name and exact-email match; otherwise it creates a fresh exact-email
policy. Duplicate or incomplete results fail closed.
Removing an ordinary member first sets `members.disabled_at`, so a still-valid Access session cannot
reach application data, then deletes the exact-email policy and revokes every session for this Access
application. The final D1 state retains the member, wishlist and history while removing admission.
Family-list reads filter disabled owners and require an enabled viewer. Wish and claim mutations
also reject disabled owners, including stale form submissions, preserving their retained data.
An interrupted removal remains visible and can be finished safely; deleting an already absent policy
is idempotent.

After removal the route forces a document navigation so Access can ask the organiser to sign
in again. If a background add fails to reach the server or loses its response, the form lets the
organiser reload Manage and check the list. The browser never automatically repeats the submission.

Before first sign-in, an organiser can correct an active invitation's email. In one D1 batch the
guarded update changes both email records, rotates the invitation ID, pauses the member and records
`cleanup_required` with the old policy ID. This prevents admission from either address during the
change. First sign-in checks the verified email as well as the member ID. Whichever write wins
prevents the other from taking over a joined account. Occupied and retained addresses are excluded.
The Worker deletes the old policy and creates a new exact-email policy. It uses the same activation
and repair paths as re-invitation. The member, wishlist, wishes, links and claims keep their IDs.
No application-wide sign-out is needed for a correction because the original identity has never
signed in and can no longer resolve this member.

Re-inviting a removed email replaces only a fully `revoked` invitation with a fresh `pending`
invitation ID. Active members and unfinished admission or removal states still block duplicate adds;
the conditional write permits only one concurrent re-invitation. The retained member stays disabled
through Access policy creation. Activation clears `disabled_at` and updates the supplied display
name in the same D1 batch, preserving the member ID, wishlist ID, first-sign-in timestamp, wishes and
claims. Interrupted re-invitations remain visible for repair even when their disabled member has
already signed in before. Fresh invitation IDs prevent an old activation from restoring access.

Copying sign-in details is an optional browser convenience after admission succeeds. It copies the
ordinary homepage URL and the admitted email, with no acceptance token or additional activation.
The helper delegates clicks so rows inserted by fetcher revalidation or client-side navigation work
immediately; unavailable clipboard access exposes the address and email for manual copying.

The organiser must be authenticated before inviting anyone. Invitation activation creates the
member/list in the same D1 batch, after the exact-email Access policy succeeds. An invited owner need
not sign in before the family can add wishes. There is no public member-creation endpoint.
Migration 0012 backfills only completed active invitations, preserves existing member/list IDs and
marks pre-existing members as already signed in using their original creation timestamp.

## Framework decision

The project uses React Router v8 in full-stack framework mode with Cloudflare's Vite plugin.

Authenticated pages hydrate React Router's client runtime through nonce-bearing scripts. The shared
`InPlaceActionForm` component uses fetchers for small mutations that should update in place, while
still rendering a native form for browsers without JavaScript. Public sharing pages deliberately
omit the React client runtime and all authenticated JavaScript bundles. A nonce-bearing static
helper hides failed shop pictures; reading and reservation forms still work without JavaScript.
The per-response nonce is also
published through Vite's `csp-nonce` meta contract so development-injected styles remain covered by
the same strict CSP; dependency-free form helpers load only after React has hydrated the document.

Why:

- loaders and actions keep reads and mutations on the server, which is valuable for claim privacy;
- the Cloudflare Vite plugin runs local server code in the Workers runtime with local bindings;
- React Router and Cloudflare support this route as production-ready;
- it avoids the compatibility layer and larger surface area of Next.js;
- it avoids the duplicated client API/state layer of a Hono plus React SPA architecture; and
- it has a broad React ecosystem while remaining comparatively small.

SvelteKit was evaluated and is a sound option, but offered no material advantage here.

## Source boundaries

| Layer                                                      | Responsibility                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `workers/app.ts`                                           | Production request boundary, Access enforcement, response headers and router entry               |
| `app/lib/auth/access.ts`                                   | Access JWT verification and tightly constrained local identity                                   |
| `app/lib/context.ts`                                       | Typed identity and binding handoff to loaders/actions                                            |
| `app/routes/home.tsx`                                      | HTTP-level loading, form intent dispatch and page composition                                    |
| `app/routes/add.tsx`                                       | Product-link draft landing page, multi-list chooser and save action                              |
| `app/routes/bookmarklet.tsx`                               | Android, Share Sheet Shortcut, clipboard and browser-button setup                                |
| `app/routes/share-target.ts`                               | Safe Android shared-text/link handoff to the editable add route                                  |
| `app/routes/family.tsx`                                    | Family sharing and organiser-only joined/waiting member administration                           |
| `app/routes/profile.tsx`                                   | Personal details, profile photo and sign-out                                                     |
| `app/routes/product-details.ts`                            | Same-origin progressive-enhancement endpoint for product-link metadata                           |
| `app/lib/bookmarklet.ts`, `public/*.js`                    | Deployment-specific add links, installation and progressively enhanced setup tools               |
| `app/lib/cloudflare/access-membership.ts`                  | Bounded, exact-email Cloudflare Access policy creation and cleanup                               |
| `app/lib/product-metadata.ts`, `app/lib/product-metadata/` | Pipeline entry point; focused transport, evidence, JSON-LD, retailer, AI and Browser Run modules |
| `app/lib/db/members.ts`                                    | Identity normalisation and member/list provisioning                                              |
| `app/lib/db/family-members.ts`                             | Admin checks, waiting invitations and family roster reads                                        |
| `app/lib/db/wishlists.ts`                                  | Domain validation, reads, mutations, claim ownership and privacy                                 |
| `app/lib/db/shared-wishlists.ts`                           | Hashed viewing links, active-link inventory and public reads                                     |
| `migrations/`                                              | Append-only persistent schema history                                                            |
| `app/root.tsx`, `app/entry.server.tsx`                     | Document shell, authenticated hydration and CSP nonce propagation                                |
| `app/components/add-wish-form.tsx`                         | Progressive frequent-add submission, local state and native form fallback                        |
| `app/components/edit-wish-form.tsx`                        | Progressive item editing, local state and native form fallback                                   |
| `app/components/wishlist/`                                 | Item fields and rows, claims, add panel and active-sheet coordination                            |
| `app/lib/wishlist-form-draft.ts`                           | Bounded lookup drafts that preserve existing input                                               |
| `scripts/installation-config.ts`                           | Validated installation identifiers merged with shared defaults                                   |
| `scripts/deploy-production.ts`                             | Matching-build check and migration-before-deployment sequencing                                  |
| `app/components/in-place-action-form.tsx`                  | Reusable progressive form, local pending state and action errors                                 |
| `app/app.css`, `app/components/`                           | Design system and shared presentation                                                            |

Keep security and database rules below the component layer. A visual condition is allowed to explain a
rule to the user, but it must not be the only enforcement of that rule.

## Data model

```text
members
  id (UUID) PK
  email UNIQUE
  display_name
  role: admin | member
  disabled_at, nullable
       |
       | 1:1 (wishlists.owner_member_id is UNIQUE)
       v
wishlists
  id (UUID) PK
  owner_member_id FK
       |
       | 1:many
       v
items
  id (UUID) PK
  wishlist_id FK
  created_by_member_id FK -> members
  visibility: everyone | except-recipient | only-creator
  restricted_wishlist_id FK, show_creator
  position, title, notes, product link, image link, price_amount_minor, price_currency, priority
       |
       | 1:0..1 (claims.item_id is the primary key)
       v
claims
  item_id PK/FK
  claimed_by_member_id nullable FK -> members
  guest_token_hash (canonical sharing-link hash for new guest claims)
  share_link_name (snapshot for guest claims, retained after revocation)
  state: claimed | purchased

family_settings
  id PK (always 1)
  currency (three-letter code, initially GBP)
  visibility_editors (creator or family, initially creator)
  show_new_creators (0 or 1, initially 1)

family_invitations
  id (UUID) PK
  email UNIQUE
  display_name
  access_policy_id UNIQUE, nullable while pending
  status: pending | active | cleanup_required | revocation_required | revoked
  invited_by_member_id FK -> members

wishlist_share_links
  id (UUID) PK
  wishlist_id FK -> wishlists (legacy single-list selection)
  name (private family-facing label, 1..80 characters)
  token_hash UNIQUE
  created_by_member_id FK -> members
  created_at

family_share_links
  id (UUID) PK
  name (private family-facing label, 1..80 characters)
  token_hash UNIQUE
  created_by_member_id FK -> members
  created_at

family_share_link_wishlists
  share_link_id + wishlist_id PK
  share_link_id FK -> family_share_links (ON DELETE CASCADE)
  wishlist_id FK -> wishlists (ON DELETE CASCADE)

shared_image_fetch_limits
  wishlist_id PK/FK -> wishlists
  list-wide minute/day counters

shared_image_requester_limits
  wishlist_id + capability-scoped requester hash PK
  requester minute/day counters
```

Tables are SQLite `STRICT` tables with foreign keys, length/state checks and indexes for wishlist
ordering and member claims. Externally visible IDs are UUIDs. A new schema change must be a new numbered
migration; applied migrations are immutable history.

The single `family_settings` row supplies the currency for new prices. The settings action accepts
one code from the runtime's supported currency list. Its update checks the organiser is still active.
Each priced wish stores its own currency and an integer amount in that currency's minor units.
`app/lib/currency.ts` uses the currency's standard fraction digits for input and display.
Price writes compare the form's currency with the saved item's currency or, for a new price,
the household setting. The SQL write repeats this check to catch concurrent changes. Clearing a
price clears both fields. A blank edit cannot clear a price saved in a different currency.
Changing the setting never rewrites wishes. On a currency conflict, `/add` revalidates its loader
after the 409 response so the new unit appears without losing the draft or list selections.

Wishlist reads order items by priority (`high`, `normal`, `low`), then by descending creation time
and ID. On Home the same selected ID is bound to both `wishlists.id` and the item join's
`COALESCE(wishlist_id, restricted_wishlist_id)` expression. This lets D1 use
`items_family_wishlist_idx` to find one list's items before sorting the visible rows.

## Wish visibility and claim privacy

The signed-in item join applies visibility before returning item fields, so an empty list remains
available and its displayed count includes only the wishes the viewer sees. Only `everyone` items
are eligible for public reads and guest actions, including through legacy links. Signed-in item and claim mutations
enforce the same viewer rules. Family responses omit storage positions that could imply hidden
rows. Creator names are joined only for wishes saved with `show_creator = 1`. Inserts copy
`family_settings.show_new_creators` in the write. Existing rows default to zero, including inserts
from a previous Worker. The picker uses a separate permission so names can stay hidden.

Only authors can make their ideas private. For ideas added by someone other than the recipient,
the organiser can allow other gift-givers with access to change the audience between family and
everyone. The update checks the current policy, viewer, previous audience and currency together.
Saving the organiser policy checks the previous choices and active organiser in one statement.
It never rewrites existing wishes. Claims remain stored through audience changes.

When a reservation action from an old tab fails, the guest and signed-in flows check whether
the viewer can still see the wish. Hidden and removed wishes return the same message. JavaScript can use the action
result to open a dialog over the already-rendered list. Dismissing it fetches the current list, and
the conflict response never includes the inaccessible wish. Ordinary form posts render the current
list with a warning.

Migration `0018` copies items and claims before replacing the tables, dropping the old child
table first to avoid cascading deletes. It preserves the audience of existing wishes. A constraint
keeps exactly one wishlist reference per item. Only `everyone` rows use `wishlist_id`. Restricted
rows use `restricted_wishlist_id`, which the previous Worker never joins. Authenticated reads
use the indexed `COALESCE` expression and the audience predicate. The preceding Worker can still
serve public wishes while an update rolls out. Leave the migrated schema in place during rollback.
New add and edit forms use distinct action names so the old Worker rejects a submission it cannot
interpret safely. Refresh forms left open across an update.

The most important boundary is implemented twice in the wishlist service:

1. `wishlistQuery` joins `claims` only when the wishlist owner is not the current viewer. D1
   therefore does not return the owner's claim row to application rendering code.
2. `WishlistItem` is a discriminated union. Owner items are
   `{ claimVisibility: 'hidden' }` and have no `claim` property; other items explicitly carry a visible
   claim value or `null`.

This is intentionally stronger than selecting all claims and hiding them in JSX. Future JSON routes,
logs, caching or UI refactors must preserve the same omission. Tests should fail if an owner's result
shape gains claim data.

Claims also use `item_id` as their primary key. The database, rather than a check-then-write sequence,
ensures two family members cannot both hold the same item. Release and purchase mutations verify the
current claimant so one member cannot change another member's claim.

## Read-only sharing boundary

A sharing link begins with 16 random bytes encoded as a 22-character URL-safe secret. D1 stores its
SHA-256 hash; the 32-character lowercase hex prefix of that hash is the stable address shown on
**Manage**. Both forms are accepted by public reads and guest mutations. New links show the stable
address immediately. For links created before this change, the original address cannot be recovered
from its hash, but it continues to work alongside the displayed address. Both stop working when the
row is deleted. The displayed address has 128 bits of entropy, but a D1 read can derive it; database
access therefore grants access to the shared lists. Each row also has a private family-facing
name and a separate internal UUID. Atomic conditional inserts count both sharing tables to enforce
at most ten active links across the household. Existing rows above that limit remain usable, but
creation stays blocked until fewer than ten remain. Unknown and removed links return the same
not-found result.

New selections use the additive `family_share_links` and `family_share_link_wishlists` tables, so
existing single-list tokens and the running Worker's schema remain compatible during deployment.
A guarded insert validates every selected UUID, the enabled actor and the combined ten-link limit.
A transactional D1 batch inserts the link and all selected wishlists together. Missing or disabled
lists cannot leave a partial selection; duplicate IDs are deduplicated. The selection is fixed at
creation while each wishlist's contents stay current.

The authenticated `/family` route is the single sharing surface for every enabled member. Its
inventory combines both tables, builds each URL from the current request origin and the hash prefix,
and shows only currently enabled owners in each visible-list summary. Responses remain private and
uncached.
A universal revocation service deletes the selected UUID from either table in a guarded D1 batch;
selection rows cascade for new links. The public page stops working immediately. Public shop picture addresses remain public.
The loader omits admission and invitation data for ordinary members, and all admission actions retain
the organiser check before any database or Access mutation.

The public query selects the list owner and ordinary item fields directly from `wishlists`, `members`
and `items`. A token-hash or displayed-address lookup unions the selected IDs from either kind of link before reading
ordinary wish details; it returns one result per selected wishlist, including empty lists.
A left join on `claims` returns a reservation enum: available, reserved, yours or bought. Public
responses never include claimant identifiers, names, hashes or another claimant’s purchase state.
Picture URLs are normalised before returning data, including existing database rows. Both signed-in
and shared pages use direct HTTPS image sources with `referrerpolicy="no-referrer"`. No product-image
resource route, proxy, edge cache, per-image access query or fetch counter remains. The page query
still checks the active link, selected lists and enabled owners before disclosing any wish details.
Legacy shared-image counter tables remain inert so deployments and rollback to earlier releases
stay compatible; historical migrations are not edited and no deletion of family data is needed.

Public list queries require the wishlist owner to have `disabled_at IS NULL`. A removed owner's
single-list link returns the same 404 as an unknown link; a group link omits that owner's list and
returns 404 if no enabled lists remain. Sharing choices and guarded creation reject disabled owners
too, including mixed selections. Existing tokens and selections remain stored for management and
become usable again if their owner is re-added. Revocation stops future list access but cannot
withdraw already viewed details or public retailer pictures.

Public responses remain `private, no-store`, use `Referrer-Policy: same-origin`, carry a site-wide
`X-Robots-Tag` no-indexing directive and load no third-party scripts or fonts. Application logs redact
capability-bearing paths. Cloudflare's edge can necessarily see the requested URL, so families should
treat each link like an invitation and stop sharing it if it travels beyond the intended people.

## Member photos

Signed-in headers, private wishlist headings and Profile use `/avatar/<member UUID>`. The resource
route resolves an admitted viewer before reading an enabled target member's email and display name
from D1. Removed members' avatar URLs return 404 without an upstream fetch. It hashes the trimmed,
lower-case email with SHA-256 on the server and requests a 160px,
G-rated Gravatar with `d=404`, following [Gravatar's avatar documentation](https://docs.gravatar.com/sdk/images/).
Avatar URLs include the displayed initials and member update timestamp so name changes and email
corrections refresh the image. The route ignores those query values and uses the verified member
for the viewer's own avatar, avoiding another lookup. Raw emails
and their hashes never enter avatar URLs in HTML or loader data. Gravatar receives the
email hash from the Worker; it receives no browser cookies, Access assertions, family request headers
or client referrer. Public sharing routes do not use this endpoint or include photos.

Avatar GETs use the per-viewer budget in `app/lib/db/avatar-limits.ts` and the bounded fetcher in
`app/lib/raster-image.ts`. The legacy `product_image_fetch_limits` table now counts only avatars.
Missing, unsupported or unavailable images and an exhausted budget return a locally generated
initials SVG. Only letters and numbers enter its text; remote SVGs remain rejected. HEAD requests
verify the member and viewer without an upstream fetch or budget consumption. Browsers can privately
cache a successful photo or initials from a direct Gravatar 404 for five minutes. Other fallbacks
remain uncached so the next request can retry. The Manage roster loads avatars lazily.

## Server-first user interface

The application uses progressively enhanced server-rendered pages and ordinary HTML forms. Core
wishlist and claim operations work without browser JavaScript. This keeps the payload small, gives a
strong accessibility baseline and permits a strict Content Security Policy.

The home-page add form uses a React Router fetcher after hydration so a successful insert can
revalidate the active wishlist, clear the completed draft and report local pending, success or error
state without a document navigation. Its server-rendered form marks itself as enhanced only in the
browser; an unenhanced document submission follows the existing post-redirect-get path. Both paths
call the same route action and wishlist service validation.

Expanded item editors use the same marked-fetcher boundary for a local pending state, validation
feedback and successful loader revalidation. A successful save closes the editor, restores focus to
its summary and shows a confirmation there; an unenhanced edit continues through post-redirect-get.
Removal uses the same marker and returns structured success for loader revalidation. The wishlist
sheet restores focus after the deleted editor unmounts; rows are never optimistically removed.

Sharing-link creation uses the family selection form's fetcher with local pending and error feedback.
The same server action returns the new address for both document and enhanced submissions.
Revalidation updates the combined inventory while the form selects the new address; delegated copy
handling also works for results inserted after hydration. The wishlist shortcut navigates to that
form with its list preselected. Profile has no sharing inventory.
Link revocation uses a link-keyed fetcher and a browser-only submission marker to preserve the native
redirect. The parent sharing list restores focus after revalidation removes a row. Revocation stays
server-confirmed and never optimistically hides a still-active link. Removing the newly created link
also removes its copy result.

The product-link helper is another progressively enhanced interaction: a small nonce-authorised,
self-hosted script starts the lookup after a link is pasted or changed. The ordinary “Fill from link”
form action remains the fallback when JavaScript is unavailable, and creating a wish never depends on
the script. The server remains authoritative. `unsafe-inline` and `unsafe-eval` are not acceptable
shortcuts.

The top navigation exposes the **Add from anywhere** setup page. The web app manifest registers an
installed Android PWA as a GET-only share target; `/share-target` validates a dedicated URL or finds
one in Android’s shared text before redirecting to `/add`. The Apple-validated shortcut in
`public/Wishlist.shortcut` uses a one-time import question to store the server-generated
`/add?url=` prefix locally; the matching manual recipe remains a recovery path. The optional clipboard
helper validates a credential-free HTTP(S) link before navigating. React does not server-render the
desktop `javascript:` link; a small nonce-authorised, self-hosted script copies a server-generated,
deployment-specific value from a data attribute into the draggable link. These entry points carry
only the product URL to `/add`; authentication, metadata lookup, validation and saving all remain
inside the protected Worker.

A minimal service worker enables installation but has no fetch handler and creates no caches. The
manifest link uses `crossorigin="use-credentials"` because Cloudflare Access protects that resource
too. Family HTML, identity state and wishlist data therefore remain online-only and continue to
receive `private, no-store`. CSP permits only same-origin workers.

New single and multi-list forms default to `everyone`. Confirmation applies only to changes to
saved wishes. The `/add` form always submits a visibility choice for other lists, with the actor’s
own copy always visible to everyone. An older `/add` form without the field promised a private
copy on other lists, so the action preserves `only-creator` for those copies, including on draft
retries. Saved wishes keep their stored visibility.

Multi-list adds use one parameter-bound `INSERT … SELECT` statement. A completeness check inside the
statement suppresses every insert when any selected wishlist no longer exists, avoiding partial saves.
The wishlist primary key and existing `(wishlist_id, position, created_at)` item index support the
selection join and per-list position lookup.

## Product-page extraction

Product import is deliberately staged:

1. Fetch at most 512 KiB from a public HTTP(S) target, with manual redirect validation and an
   eight-second timeout.
2. Detect verification and CAPTCHA pages before accepting any details or invoking AI. Retry once,
   using a retailer-specific alternate public product route where an adapter can derive one. Amazon
   UK challenges Cloudflare egress on some desktop product pages, so its retry fetches the equivalent
   lightweight mobile page while the editable draft retains a clean canonical `/dp/` product link.
3. When a blocked response, verification page or empty application shell would otherwise end the
   lookup, ask the Browser Run `content` Quick Action to render that already-validated public URL.
   It receives no family headers, cookies or identity, blocks image/media/font downloads, has a
   ten-second navigation/action timeout and is attempted at most once. Its JSON response is read up to
   four MiB so large rendered pages can be parsed before their HTML is trimmed to the extraction limit.
   Oversized responses receive a distinct safe diagnostic. Response and navigation URLs are validated
   before the same deterministic extraction runs again. Browser Run is identifiable automation and
   may still be challenged; failure quietly preserves manual entry.
4. Run the bounded HTML through one native `HTMLRewriter` evidence pass. Ordered rules prefer a
   retailer's explicit current/base price and primary product image, then JSON-LD, Open Graph,
   schema.org microdata and known visible product fields. Retailer adapters contain narrowly scoped
   rules such as Amazon UK title cleanup, price selection and high-resolution image selection.
   eBay UK pages get a two-MiB extraction window because their current primary price can follow
   large scripts beyond the general 512-KiB limit; only the primary item price is used, not finance
   offers or recommendations. Standard metadata remains the default for every other site.
   The lookup checks the form currency against the household setting. Only a matching price can
   fill the draft. A bare `$` needs a currency code. Distinct symbols such as `CA$` and `US$`
   must agree with the shop's metadata. No exchange rates are used.
5. If a reliable title or price in the family currency is still missing and AI is enabled,
   remove scripts, styles, navigation, site headers and footers, forms, cookie controls, adverts,
   recommendations, reviews,
   social controls and repeated text. Headings, price-adjacent lines and main product content are
   prioritised, deduplicated and capped at 10,000 characters. If deterministic rules found no image,
   collect at most eight public HTTPS image candidates from that same reduced page, rejecting obvious
   logos, icons, tracking pixels and small assets.
6. Ask the configured Workers AI model only for the missing fields and, when candidates exist, the
   index of the most likely primary product image. Page evidence is explicitly treated as untrusted
   data, not instructions. A returned title or price is accepted only when it appears in the reduced
   source text; an image selection is accepted only when its integer index resolves to the original
   validated candidate. The model cannot provide or invent an image URL.
7. Return an editable draft. Browser and AI timeouts, exhausted free allocations, capacity errors
   and invalid output quietly leave the best deterministic result or manual form in place.

JSON-LD product candidates remain separate. Prefer an exact product URL, then the page's explicit
main entity, then page relationships and query-independent URL matches; otherwise retain the first
product for compatibility. Exact variant URLs outrank query-independent matches. Only the selected
product contributes structured titles, offers and pictures, so recommendations cannot fill its gaps.

Failed lookups carry a safe diagnostic summary to both the JSON helper and ordinary form responses:
the requested hostname, attempted fetch/retry/browser stages, numeric HTTP statuses, fixed outcome
descriptions and elapsed time. Browser timeouts, service HTTP failures, oversized pages and invalid
service responses have separate fixed descriptions. No page HTML, full URLs, query strings,
credentials, response headers or raw exception messages enter this summary. Browser-service failures
and shop failures are distinct.
The form keeps these details collapsed, with an optional clipboard control and selectable text.

Product images remain HTTPS URLs rather than copied binary data. Deterministic metadata remains the
first choice; AI picture selection happens only during an already-needed enrichment pass and only
from validated page candidates. Lists and previews hotlink these pictures directly. The shared
validator in `public/product-urls.js` rejects non-HTTPS, credential-bearing and obvious private/local
addresses on write, read and live preview. CSP allows `https:` only for images; scripts, connections
and other resource types retain their existing restrictions. Image elements suppress referrers.
Retailers therefore receive the visitor's network request but no wishlist address, sharing token or
Access assertion. They may receive their own cookies where the browser allows them; the site-wide
privacy disclosure explains this. Browser/retailer caching governs reuse. Unavailable or blocked
pictures leave the wish text and controls usable. No Worker picture requests, D1 counters, R2 bucket
or image-processing service is required. Private Gravatar photos retain their separate bounded
server fetch so email hashes are not exposed in the browser.

No Access assertion, cookie, family data or requesting-user identity is sent to the model. The model
cannot fetch another URL, invoke a tool or persist anything. Only the ordinary add-wish action can
save the checked draft.

## Local and production identity

Production accepts only a verified Access assertion for the configured team issuer and application
audience. It returns a generic authentication failure when the assertion is invalid and a service
configuration failure when required settings are missing.

Development can synthesise one fixed email only when both conditions are true:

- the bundle is running in Vite's development mode; and
- the request hostname is loopback (`localhost`, `127.0.0.1` or `[::1]`).

This mechanism avoids storing developer credentials and cannot be enabled through a production
environment variable.

## Why Cloudflare

The goal is a private family application without an ongoing server-administration hobby. Each
household owns its installation and Cloudflare account; this is not a shared hosted Family Wishlist
service. Cloudflare is the supported hosting platform, rather than an alternative to ownership.

- **Managed infrastructure:** [Workers](https://developers.cloudflare.com/workers/) runs on
  Cloudflare's global network. There is no home machine to keep online, operating system to patch,
  router port to expose or separate reverse proxy to maintain. Global compute does not mean this
  application replicates its D1 database everywhere or guarantees equal latency worldwide.
- **Admission and sign-in:** Access handles exact-email admission and one-time PIN delivery; the
  Worker independently verifies its signed assertions. The application needs no password database
  or separate login-email service. Access configuration and account security still need care.
- **Recovery:** D1 [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) is
  always enabled on production databases, with seven days of history on Free and 30 on Paid.
  This bounded recovery window is not an independent backup. Operators should keep appropriate
  private exports and practise the [restore procedure](BACKUP_RESTORE_UPGRADE.md).
- **Optional import assistance:** [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)
  and [Browser Run](https://developers.cloudflare.com/browser-run/limits/) offer free allocations
  without a separate AI vendor account or a locally maintained browser/GPU server. They are bounded
  fallbacks, not unlimited services or a guarantee that a shop can be read. Manual entry remains usable.
- **One operating environment:** bindings connect compute, database and optional helpers. Builds
  supports deployment from the installation's repository, with migrations preceding Worker updates.
  Deploying a repository change and obtaining upstream changes are separate responsibilities.

The costs of this choice are platform-specific APIs, dependence on Cloudflare availability and
account policies, and processing of application data by Cloudflare. Free-tier allowances are finite
and can change; see the dated [deployment guide](DEPLOYMENT.md). The project does not promise
offline operation, a Docker/NAS installation, jurisdiction-specific processing or a free-tier SLA.
SQL exports aid data portability, but moving the complete app elsewhere requires replacing its
Workers, D1 and Access integrations. Operators still manage invitations, updates, usage and backups.

## Cloudflare services

- **Workers:** application compute and server rendering.
- **D1:** relational application data and migrations.
- **Access:** invitation-only authentication using an exact email allow-list, one-time PINs and a
  setup-enforced 30-day application session.
- **Access API:** organiser additions create one exact-email Allow policy using a narrowly scoped
  Worker secret; it does not send invitation email.
- **Workers AI:** product-detail enrichment for incomplete public page metadata.
- **Browser Run:** one-shot rendered HTML fallback after an ordinary product-page fetch cannot
  provide usable content.
- **Workers Logs:** operational logs without assertions, private claims or sensitive query strings.

R2, KV, Queues and application-managed email are intentionally absent. Introduce another service only
for a concrete requirement, with free-tier and setup impact documented. Product import continues to
work without Browser Run or Workers AI; their bindings are included because they materially improve
the existing helper without becoming persistence or availability dependencies.

## Security and caching baseline

- all application documents are `private, no-store`;
- CSP allows only the resources the application currently needs and no third-party scripts/fonts;
- form actions remain same-origin, with a `same-origin` referrer policy so browsers send a verifiable
  `Origin` header for ordinary HTML form posts; opaque, missing and cross-origin mutations are rejected
  before authentication, and mutation bodies are capped at 32 KiB;
- external product links accept only HTTP(S), reject embedded credentials and render safely;
- product pictures hotlink validated HTTPS URLs with no referrer; remote hosts receive browser
  requests, as disclosed in the site-wide cookie and picture privacy notice;
- product metadata fetches accept only public HTTP(S) pages, validate each redirect and use the same
  restrained desktop-browser navigation profile for initial requests and retries. They never forward
  user headers, credentials, cookies or referrers, stop after 8 seconds, inspect at most 512 KiB of
  HTML and reject verification pages;
- Browser Run is called at most once and only after an ordinary metadata request fails, receives only
  the validated public product URL, returns bounded HTML, and must pass the same public-navigation and
  challenge checks before extraction;
- AI receives at most 10,000 characters of reduced public-page text, returns only draft fields and
  cannot override deterministic metadata or persist data;
- every metadata/AI entry point shares a D1-backed budget of 12 lookups per member per minute;
- every user-controlled database value uses a prepared statement with `.bind()`;
- only an authenticated admin member can create a family invitation, the Access API request can create
  only the exact-email policy shape constructed by the server, and only an active D1 invitation can
  provision any member after the first organiser;
- mutations validate type, length, UUID, ownership and allowed state at the server boundary;
- errors shown to users do not reveal internals;
- logs omit tokens, private claim surprises and query strings;
- public sharing secrets are hashed at rest, redacted from application logs and limited to their
  selected lists; guests can see availability and manage only the current link’s reservations;
- public sharing Access applications are hostname-specific, idempotently created from the same
  bounded implementation used by setup, and rejected if their destinations or policy drift; and
- format, lint, type, Workers-runtime tests, build and dependency audit gate every push.

## Deployment boundary

Shared `wrangler.jsonc` has a local-only D1 identity and no Cloudflare account ID. Vite merges the
ignored `.wishlist-installation.json` or the build variable `WISHLIST_INSTALLATION` into a generated
configuration. The production script rejects a build for a different installation before running
any remote migration. See [Installation settings](INSTALLATION_CONFIG.md).

Before first login, setup checks the member and wish schemas, the family settings row and the deployed D1 UUID.
`setup:access-app` uses the wider `cf` API CLI to provision or verify an exact Worker destination and
email-code policies. `setup:access` checks that boundary before applying sessions/sharing and
installing all six runtime settings over Wrangler stdin. The scoped token is not written locally.
Wrangler subprocesses use the installed Node entry on every OS, avoiding Windows command shims.

`main` is connected to Cloudflare Builds for the reference deployment. Application deployments are
automatic after a push; pending D1 migrations run through `deploy:production` before Worker deployment. Initial
Access, DNS and token setup remain separate operations. The setup command and first viewing-link
action use that scoped token to configure only the documented public paths. Later exact-email
additions are deliberately performed by the organiser from `/family`.

The removal/re-invitation update uses existing `disabled_at` and invitation states without a new
backfill. Previously removed members are restored in place, and supported named sharing tokens are
retained. Upgrade regressions populate a database at migration `0011`, apply the remaining migrations
in order and repeat the migration run, checking preserved IDs, wishes, claims, invitations and links.
The group-sharing migration is additive so the previous Worker can continue using its existing
tables during deployment. Production command tests also enforce stopping on migration failure and
retaining applied SQL when the subsequent Worker deployment fails.

Public fork setup is documented in [DEPLOYMENT.md](DEPLOYMENT.md). The maintainer checkout may also
contain an ignored `.private/WRANGLER_PROFILE.md` with account-specific context; it must remain private.

## Guest reservations

Every existing and new sharing link allows guest claims through ordinary server-rendered forms.
Only POST to the exact shared-list path bypasses Access; the Worker and action both enforce same-origin
forms and bounded bodies. Public pages use `Referrer-Policy: same-origin` so native forms send a valid
Origin, while external links retain `noreferrer`. Shared HTML remains private/no-store and omits
the authenticated client runtime. Its optional scripts handle the one-time footer notice, picture
failures, expandable titles and the reservation dialog.

The sharing URL is the reservation identity. New guest claims store the active link's full canonical
`token_hash` in `guest_token_hash` and copy its name into `share_link_name`. Both the original URL and
the address displayed on **Manage** resolve to that same hash, so devices and URL aliases see the
same reservations. POSTs reserve in one step, with no guest cookie, confirmation or recovery code.
Public shared HTTP requests still redirect to HTTPS before routing.

Migration 0016 adds only the nullable name column, preserving existing claims and compatibility with
the previously deployed Worker. Reservations written by the former browser-credential flow have no
originating link information and a null name. They stay reserved, cannot be adopted by an arbitrary
link and can be cleared by an enabled family member other than the wishlist owner. Existing guest
cookies are ignored and no longer renewed. Their removal does not affect reservations.

The item primary key prevents member/link double booking with one conditional insert. Every guest
write checks active link membership, an enabled list owner and, for edits/deletes, the matching
canonical link hash and a non-null link name inside its SQL statement. Each public query returns
purchase state only for that link's claims; other links and member claims appear merely reserved.
The private link name never enters the public query's result. The signed-in owner query excludes
all claims at its SQL join and result type. Other family members see the stored link name, including
after revocation, or “A guest” for old browser-owned reservations. No claimant hash is returned.

Mutation budgets are atomic D1 counters: 200 attempts per sharing link per UTC hour, including
unsuccessful reservations. The original and displayed addresses share the counter across devices.
Admitted requests prune counter rows older than 24 hours. Revocation removes access, not reservations.
An enabled family member other than the owner can explicitly clear guest reservations. On someone
else's wishlist, the organiser can also assign a guest reservation to an enabled member other
than the owner. One conditional update checks the role, members, list, item and guest reservation
creation time, then replaces its guest hash and link name with the buyer's member ID. The gift
keeps its current state, including a purchase marked since the organiser opened the form.
Subsequent changes follow the existing member claim rules.

## Cookie transparency

`SiteFooter` renders the project footer with a link to `/shared/cookies`, followed by a separate `CookieBanner`
footer on family pages, shared views and route error pages. The banner is fixed to the bottom of the
viewport, independent of page length. The footer and banner link directly to the server-rendered **Cookies & privacy** page.
The privacy page uses the existing shared-path Access bypass. It renders without browser scripts, identity or database access.
The links suppress the referrer so a sharing token stays out of the privacy request. The small nonce-protected `cookie-notice.js` helper
shows an introduction once per browser, automatically setting the fixed local preference
`wishlist-cookie-notice-seen=1` when shown. It is display state, not acceptance, an identifier or a
server-side record. The helper measures the visible bar with `ResizeObserver` and updates a
nonce-protected style element to reserve its height. This keeps page controls and the project footer
reachable above it without relaxing CSP or adding inline style attributes. Closing the bar or
navigating away clears that space. Later visits and newly rendered footers skip the introduction. An optional Close
button hides it immediately. If storage is unavailable, only the permanent footer link appears.
Without JavaScript, the introduction stays hidden and the full explanation remains accessible.
The notice lists Cloudflare Access cookies, purposes, lifetimes and the effects of deleting or
blocking them. It explains that shared-link reservations work without cookies. Shared pages use
the same one-time notice and privacy page link as family pages, with no extra introduction. There are no app analytics, advertising scripts,
localStorage or sessionStorage identifiers. The local notice preference contains only the fixed value
`1` and is never sent to the server. See [Cookie operation](COOKIES.md) for the UK assessment
and the installation operator's responsibilities.
