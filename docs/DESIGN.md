# Product design

## The feeling

Family Wishlist should feel like opening a parcel on the kitchen table: warm, useful, slightly
imperfect and unmistakably personal. Every choice should feel at home in a family tool, with the
warmth and clarity of a handwritten list.

The interface uses paper, kraft tape, cotton string, gift tags and editorial still-life imagery as
quiet design cues. These materials should support the task rather than turn every control into a
novelty.

<p align="center">
  <img src="assets/wishlist-overview.jpg" width="1200" alt="Family Wishlist interface with paper, parcel tape, gift tags and an evergreen action panel">
</p>

<p align="center"><sub>The desktop workspace brings the mark, family gift tags, paper list and taped add form together.</sub></p>

## Information architecture

Link to the standalone **Cookies & privacy** page from the project footer. Its compact introduction is a separate footer
bar fixed to the bottom of the viewport, visible on both short and long pages. Reserve its measured
height so it cannot cover the last controls or footer links, and respect the mobile safe area. It
appears once per browser and records that it was shown automatically; never ask people to accept
required cookies or click to acknowledge the notice. A Close button can hide it immediately.
Link the introduction to that same public page. Both links work without expanding the footer, and the page is readable without JavaScript. Use only the fixed local preference
`wishlist-cookie-notice-seen=1` to remember showing the introduction; no new cookie or visitor identifier
is needed. If storage is unavailable, keep the permanent footer link without a repeating introduction.
Explain that Family Wishlist uses required cookies, while directly loaded product pictures have
separate hosts and cookie policies. Do not put a cookie strip above the page header.

The signed-in home has four stable regions:

1. **Identity:** the Family Wishlist mark and the current member.
2. **Family selector:** one looped-string gift tag per member over a quiet parcel-table image.
3. **Active wishlist:** one person's complete list, with an always-open add form alongside it on
   wider screens.
4. **Project footer:** the Family Wishlist brochure site, source repository, licence, issue reporting,
   self-hosting and version. The prominent **Family Wishlist** link opens `https://familywishlist.org/`;
   **Source code** remains a secondary link to GitHub, and **Set up your own** links to the repository's
   setup instructions.

The signed-in header is identical on every route for the same member. The mark sits at the left,
followed by Wishlists, Add from anywhere and Manage for every member. The member's display
name, photo and Profile link form one destination at the far right. On phones, keep the mark and
profile on the first row and the other destinations below. Long names truncate in the header while
the full name remains available in the link's title. Keep the current destination in place and mark
navigation links with a quiet strip of parcel tape.

Show the owner's Gravatar beside the active wishlist heading and a larger preview on Profile.
On Manage, use the same photo for joined members and for invited members whose accounts are ready.
Show initials for entries awaiting setup or removal.
Use restrained square photos with slightly softened corners; missing or unavailable photos show
the person's initials. The photo repeats the adjacent name, so it has empty alternative text.
Profile links to Gravatar with guidance to create or change a photo using the same sign-in email.
Keep this help off the everyday wishlist and keep avatars within the signed-in family space.

Only one wishlist is rendered as the active working area. This prevents a family with many members
or long lists from becoming one enormous dashboard. The selected list is represented by a `list`
query parameter so it remains linkable and survives form actions.

The product model remains deliberately small: one member, one list. Birthdays, Christmas and other
occasions do not create separate list types. A wish can stay useful throughout the year.

**Add from anywhere** is a stable top-level destination rather than a profile-only setting. Its setup
page begins with an evergreen **On this page** bar that jumps directly to Android, iPhone/iPad or
desktop instructions. Underlined links and down arrows mark the section destinations. On narrow
screens the links stack in full-width rows with generous touch targets. Android’s install-once Share-menu journey is followed by the iPhone and iPad Share Sheet
journey with a tap-by-tap Apple Shortcut recipe and the deployment-specific address ready to copy.
The desktop bookmarklet follows, called the “browser button” in family-facing copy, with a visual
demonstration of the drag from the real button towards a labelled bookmarks bar. Do not assume that a
conventional button label or an action name explains any unfamiliar setup interaction: name the menu,
search field, exact choice and visible result. Every route must explicitly end at an editable draft,
not imply that a wish is saved automatically.

Sharing lives on **Manage** for every member. Household administration on that page is visible
only to the organiser. Below its heading, reuse the **On this page** bar from
**Add from anywhere**. Show **Sharing links** for everyone. The organiser also sees **Family settings**,
**Family members** and **Add someone**. These ordinary section jump links work without JavaScript.
In **Family settings**, put the code first so it remains visible on narrow screens. Show the name
beside it and clear the save confirmation when someone picks another option. Make clear that existing
prices keep their currency.

Adding someone creates their wishlist immediately. Their exact email remains required. Show **Not signed
in yet** until their first authenticated visit, keep the optional **Copy sign-in details** control available, and allow
the organiser to remove access even before that visit. After a successful addition, clear the add
form, return focus to the name field and show the confirmation beside the form so the organiser can
see immediately that the person and wishlist are ready. It shows
joined people and those waiting for their first login, with an add form kept apart from the everyday
wishlist. Cloudflare policy terminology and deployment setup stay out of family-facing copy so the
normal list never feels like an admin console. Put **Remove access** behind a native disclosure with
a second explicit action. Its warning must say that the person can no longer sign in, everyone will
be signed out once, and the person's wishlist and wishes are kept but hidden from everyone until
the organiser adds them again.

Place **Correct email** alongside **Copy sign-in details** only for people who have never signed
in. Pre-fill the current email, explain that their wishlist stays with them and keep errors next
to the field. If an add is interrupted, offer **Reload Manage** so the organiser can check the
family list before trying again.

**Manage** is the single creation and management surface for sharing links. A visible
**Share this list** shortcut in the active wishlist heading opens that page's **Sharing links**
section with the current list ticked. Visiting the section directly leaves checkboxes unticked.
The form lets any member choose one or more lists and explains that guests see wishes set to
**Everyone** on those lists. Ask who the link is for, with an example such as “Uncle David”. Explain
that this private name helps the family recognise it later.

Creating a link stays beside the form when JavaScript is available. Show “Creating link…” and
disable repeat submissions while waiting, then select the new address ready to copy and refresh the
inventory. Keep errors beside the form and preserve sharing choices. The ordinary server form must
also work without JavaScript.

Show all active links together below the form, including older single-list links. Each entry gives
its private name, currently visible wishlists, creator, creation date, a selectable URL with a
**Copy link** control and an explicit **Stop sharing this link** action. Say when no lists are
currently visible. Explain the household-wide allowance of ten active links and replace the creation
form with a clear explanation when that limit is reached. Tell members that older links may have a
different previously sent address and that both addresses work. Keep technical terms such as
“revoke” out of family-facing copy.
Profile contains personal details, photo guidance and sign-out; it has no sharing-link inventory.

Stopping sharing first opens a native disclosure explaining that the link will stop working, with
a second explicit **Yes, stop sharing this link** action. Keep the disclosure trigger in place as
it opens, including on narrow screens. Closing the disclosure cancels without
changing anything. Stopping sharing updates the row in place after server confirmation and preserves unfinished sharing
choices. Show pending feedback and errors beside that link. Move focus to the next link's stop-sharing
summary, the previous one if necessary, or the empty message when none remain; leave focus alone if
the person moved elsewhere while waiting. Without JavaScript, retain the normal form redirect.

Access sign-out affects the same email on every device, so it does not belong in the everyday header.
Keep **Sign out on all devices** with the signed-in email on Profile, behind a native disclosure that
states the effect and requires a second, explicit **Yes, sign out everywhere** action. Reassure the
person that other family members stay signed in.

The page calls the admin the “family organiser”. Waiting rows offer optional sign-in details to copy:
the normal homepage address and the exact email to use. The add form and success message make clear
that access is already ready and sending this message is optional. The copy control must work as
soon as a new waiting row appears without a refresh, including after client-side navigation. Do not
claim that an email was sent. The organiser can share the message through their preferred private channel. Status is plain text rather
than a pill or software-dashboard badge.

An incomplete addition shows **Access needs attention** and **Finish adding them**, so the required
access repair stays distinct from the optional message.

## Core journeys

### Adding or improving an idea

Any admitted member can choose a person, add a wish or open “Edit this wish”. The add form stays in
reach beside the active list on laptop-sized screens and follows the list on small screens; edit
forms open in a focused dialog, with inline disclosures as the no-JavaScript fallback. A new wish
asks for its optional product link first so the page can fill the name and price in the family
currency when a shop shares them. The person checks that draft and can change every value before
adding it. A visible “Fill from link” control keeps this useful without
JavaScript, while pasting or leaving the link field triggers the same lookup when enhancement is
available. When JavaScript is available, adding stays on the working page with a local pending state,
an error beside the form or a short success confirmation; the successful form clears only after the
updated list has arrived, then returns keyboard focus to the title for another quick add. Submitting
also dismisses any earlier product-lookup feedback so it cannot duplicate the authoritative add
result. The same add remains an ordinary server form and redirect without JavaScript. Adding a wish
without a link remains supported. Titles, useful buying notes, an
approximate price and a human description of priority are enough.
Show the three-letter currency code beside **Rough price** and match the example to its precision.
On edits, show the saved price's own currency.

Use the shared [Dropdown](../app/components/dropdown.tsx) for single choices. A paper menu opens
above or below the field, with a tick beside the current choice. Keep the menu within the screen
even in a scrolling dialog. Arrow keys move the highlight, Enter confirms and Escape closes the
menu without changing the value or closing the dialog. Let people search the long currency list by
code or name. Keep a labelled, working select for browsers without JavaScript or popover support.

Where visibility is available, put a compact **Visible to** picker below a dashed rule in
the form footer. Put **Everyone** first and select it for new wishes. For a surprise, offer
**Family except [name]** and **Only you**. On **Add from anywhere**, show the picker when someone
else’s list is ticked. If they also select their own list and choose to hide the gift on other
lists, remind them that their own copy stays visible to everyone.
Only show the picker to people who can change the audience. When the organiser
allows other gift-givers to edit the audience, disable the private option for them. Refer to
“the person who added it” when the creator’s name is hidden. Below the picker, group that line with the explanation
that **Everyone** includes the recipient and anyone with a shared link. Use 12px text with a 20px
line height and leave a clear gap before the actions.
New wishes need no confirmation. When editing a saved wish, put the confirmation between the
picker and save when showing a hidden wish to the recipient or narrowing its audience. Keep the
warning about narrowing independent of reservation status. Beside the title
of a restricted wish, put a small **Only you** or **Hidden from [name]** tag that can wrap on smaller
screens. Show the tag only for restricted wishes. When names are enabled for a wish, use a muted line
beneath the title on other people’s lists to say who added the wish, including **Added by you** for the viewer’s own
contributions. On their own list, show that line only for wishes added by someone else. Keep it
separate from buying status and omit it from shared links.

Failed product lookups keep their friendly message and manual-entry route. A collapsed **Technical
details** disclosure below the message shows a safe, selectable troubleshooting summary; **Copy
diagnostics** appears when clipboard support is available. Keep it out of successful and empty states,
and clear it when the link changes, another lookup starts or the wish is submitted.

When the add form follows the list on narrower screens, show “Add a wish” beside the list heading
as a native jump link to its focusable form heading. Keep the wishlist compact: a small gap after
the heading, no extra rule above the first wish, and restrained row padding.
Keep the wish count and “Share this list” on the same line. On mobile, place this pair below
the title and “Add a wish” shortcut rather than stacking all three tools vertically.
The active wishlist heading is a modest serif section title, not a display headline: cap it at
2rem on desktop and use 1.65rem on mobile, with a shallow top inset so wishes begin sooner.

In the saved list, keep price with the title and notes. With JavaScript available, limit saved wish
titles to two lines with an ellipsis on both family and shared lists. Offer **Show full title** only
when the rendered text is clipped;
opening it reveals the complete heading in place, with **Show less** to collapse it again. Keep
short titles free of extra controls, allow long unbroken words to wrap, and recalculate after edits,
navigation or a width change. After editing a title, return it to the compact view and remeasure it.
Preserve the complete saved title and show it in full when enhancement is unavailable. Keep gift
and priority labels outside the clipped title.

Show gift status as a quiet sentence below the details, without a boxed panel or heavy vertical rule.
Place the small underlined **Manage reservation** link immediately after a guest’s buying status.
Open assignment and clearing in the compact action dialog. Keep the wishlist stationary while
the dialog is open and keep the clear confirmation inside it.
The wrapping action line contains the
shop link and relevant buying controls, with a small “Edit this wish ▾” disclosure at the right for Edit and
Remove. Keep touch targets at least 44px high. The footer must reach the same right edge whether a
wish is unclaimed, claimed or bought. Opening the disclosure must not resize the row when JavaScript is available;
support outside-click and Escape dismissal and ordinary Tab navigation rather than ARIA menu roles.
When a picture leaves too little room, let the footer span the item content's
full width; use the available content width rather than only the viewport to choose this layout.
Give the “See where to find it” shop link a filled evergreen treatment and retain its external-link
arrow, making the buying route more prominent than list maintenance. Keep it a semantic link, including
on the shared list. Without JavaScript, the Edit link opens the selected wish's inline form on a new
page load. Remove keeps its inline confirmation. With JavaScript, open the editor on demand without
another request. Opening the enhanced editor must
not change the position or width of the image, metadata or claim controls above it. With JavaScript,
saving closes the editor and dropdown, updates the wish in place, shows “Changes saved.” in the footer,
and returns keyboard focus to “Edit this wish”. Opening an editor clears the previous confirmation.
A failed save keeps the editor open with its draft and moves focus to its local error; an
unenhanced save retains the ordinary form redirect. Give **Top wish** a brick-red line on the left
and **Nice to have** a muted grey line. Normal wishes have a plain left edge and no priority label.
Keep the row content aligned across all three priorities. Present top wishes first,
ordinary wishes second and nice-to-have wishes last, with newer additions first inside each group.

Use the reusable native action dialog for editing and removal when JavaScript is available, so the
list stays stationary at its current scroll position. The edit dialog is medium-sized on desktop and
nearly full-screen on mobile; removal uses a compact confirmation. Keep focus inside the dialog,
support Escape and an explicit Cancel button, and restore focus on dismissal. Do not dismiss on
backdrop clicks. If an edit has changed, ask whether to keep editing or discard changes before closing.
While a save or removal is pending, keep the dialog open and disable repeat actions. Without
JavaScript or native dialog support, retain the ordinary inline disclosures and forms.

When a reservation action fails because the wish became hidden, show a compact dialog over the
list the visitor already had open. Dim the list without blurring it, and place the dialog away from
the attempted action. **Refresh wishlist**, Escape and a backdrop click all refresh the list and
restore its previous scroll position as closely as possible. Use the same dialog for family members
and guests. Plain form submissions show the warning on the refreshed list.

Put **Remove** below **Edit this wish** inside the dropdown, outside the editor. It names the wish,
explains that removal cannot be undone, and requires **Yes, remove this wish** before submitting.
Cancel is initially focused in the removal dialog. Closing the confirmation cancels. This follows
the same two-step pattern as stopping sharing and
removing family access, including without JavaScript. Draft-only picture removal and reversible
gift-claim changes do not need an extra confirmation.

Removing a wish shows a local pending state and waits for the server before removing its row and
updating the count. Focus moves to the next wish, the previous wish when removing the last row, or
the empty-list message when no wishes remain. If the person moves focus elsewhere while waiting,
leave it there. Failed removals keep the confirmation open and show its local error. Removal ignores unfinished
edit-field validation and retains the ordinary form redirect without JavaScript.

When a shop publishes a product image, show it as a modest square preview rather than turning the
wishlist into a catalogue grid. The picture is an editable convenience: it may be removed or replaced
before saving. With no picture, show a compact “Add a picture” control without an empty thumbnail,
shaded block or repeated label. Show the thumbnail and labelled picture controls once a preview
exists; keep the direct picture
address behind explicit **Add picture** or **Change picture** controls so implementation language does
not dominate the form. Saved images support recognition beside the wish's written details; they do
not replace the wish name, and repeated adjacent alt text should be avoided.

### Quietly buying a gift

On someone else's list, “I’ll get this” is a compact secondary action. A claimed gift shows
“You’re getting this”, with **Mark as bought** and a quiet **Cancel claim** text action. A bought gift
shows “You’ve bought this” and **Mark as not bought**, which retains the claim. Choices made by another person are informative
rather than actionable. Give claimed and bought wishes the same pale sage wash across the entire row
and an outlined evergreen shop link. Place a tick and **Reserved** or **Bought** beside the title.
Keep the sentence identifying the giver. Marking a wish as bought or as not bought changes the label
in place. Cancelling the claim restores the ordinary paper row and filled shop link. The recipient's
signed-in list always uses the ordinary row and omits gift status.

On shared lists, give every reserved wish the same sage wash and outlined shop link, with a tick and
**Reserved** beside its title. This includes the current link's reservations. Show **Bought** only
for the current link's own purchases; other people's claims and purchases both stay **Reserved**,
with no buyer details. Marking a guest's purchase as not bought restores the **Reserved** label and
keeps the wash. Releasing a reservation restores the ordinary paper row and filled shop link.

When JavaScript is available, these small actions update in place with a
local pending state and an error beside the affected wish. The same controls must remain ordinary
server forms without JavaScript; optimistic presentation must never override the server's answer to
a competing claim.

On the recipient's signed-in list, claim data must not merely be hidden with CSS: it must be absent from
the server response. Do not spend permanent page space explaining this invariant. Keep the warm,
plain-language reassurance in project guidance instead: “If someone decides to get you something
from this list, we’ll keep it secret so the surprise isn’t spoiled.”

### Sharing ideas with wider family

The link-shared view is a calm paper list with the Family Wishlist mark, the person's name,
wish count and ordinary wish details. It has no signed-in navigation, wish editing or add controls. Every link offers guest reservation
controls with explicit text status: Available to give, Reserved, You’re getting this, or You’ve bought
this. Anyone opening the same link sees and can change that link’s reservations on any device.
Keep reservation actions to one click. Begin with the wishes and list navigation, without an
instruction block, first-use confirmation or recovery disclosure. Reuse the ordinary site footer
and its one-time cookie notice. Explain link ownership when creating a link on **Manage**.
The absence of those controls is sufficient; do not add software-oriented explanations about what a
public visitor cannot do.

When a sharing link includes several lists, introduce it with **Family wishlists** and the same
gift tags used for member navigation. On shared pages the tags jump to each person's paper sheet;
their decorative images load from the public shared-assets path. Give the tag board the same full
page width as the signed-in selector, so the same names wrap at the same viewport widths. Only the
paper sheets use the narrower reading width. Each selected list has its own heading and shared wish
count. Use **No wishes have been shared on this list.** for any empty shared list. Keep the whole
view readable without scripts.

### Finding the right person

Member navigation uses paper gift tags with a visible cotton-string loop through each tag hole and a
clear active state. The grid always begins at the left edge of the family board, including when it
contains a single tag, and a single tag stays tag-sized rather than stretching across the page. Tags
should be short and compact enough for at least seven to share a typical desktop row when space permits,
with three equal columns on phones. Keep a minimum 44px touch height and reserve space below each row
for the string. Clip only the paper background to the tag shape, never the string or focus outline.
They may wrap into additional rows and must work with long display names. Supporting copy is
deliberately sparse: only the signed-in member's tag carries **My wishlist**; other tags rely on the
member's name alone. Every tag should lift on hover, including inactive tags, and switching lists must
not jump the page down to the list. They are navigation, not filter chips.

The tag body, layout and states remain responsive HTML and CSS. The reinforced hole and fibrous cord
use the small transparent
[`public/shared-assets/tag-string-hanging.png`](../public/shared-assets/tag-string-hanging.png) cut-out. Its eyelet
is anchored at the tag hole and its loose loop falls down and left under gravity, so the material
detail and physical direction do not depend on fragile CSS drawing.

## Visual language

### Type

- Display: Iowan Old Style with Palatino and Georgia fallbacks. Use it for the mark and important
  human headings.
- Interface: Avenir Next with Trebuchet and system fallbacks. Do not download third-party fonts; this
  keeps setup private, fast and self-contained.
- Small uppercase copy is reserved for labels and orientation, never paragraphs.

### Colour

- Canvas: warm wrapping-paper cream.
- Paper: quiet off-white.
- Ink: soft charcoal rather than pure black.
- Evergreen: the primary action and identity colour.
- Kraft: tape, edging and physical detail.
- Brick red: high-priority and destructive emphasis.
- Sage: reserved and bought wish backgrounds.

Colours must retain sufficient contrast without resorting to saturated software-product blues.

### Shape and depth

- Corners are square or very slightly softened—never full capsules.
- Paper sheets may use grounded offset shadows, faint fibres and small rotations.
- Tape and string are occasional accents, not borders around every section. A tape piece should
  normally bridge two adjacent surfaces; avoid stacking pieces on the same seam.
- Two restrained tape pieces bridge the canvas and footer so the final dark paper layer feels held
  to the page without crowding its links.
- Wishlist items are rows separated by rules. They are not nested cards.
- Buttons are rectangular and tactile. Links remain recognisable as links.

### Icons

Think of the star someone would draw beside their favourite idea on a paper list. Give **Top wish**
a slightly uneven five-point outline in the same brick ink as the label. Keep the star and words
together outside the title on both family and shared lists. **Nice to have** stays text-only.

Use the evergreen tick beside **Bought** and **Reserved**. It can sit alongside the star when both
apply. A chain link identifies **Share this list**, an outward arrow follows the shop and Gravatar
links, and the **Edit this wish** chevron points up while its disclosure is open. Keep navigation,
form labels and confirmation buttons text-led so the marks stand out where they carry meaning.

Use two overlapping sheets for clipboard copy actions and a landscape print for **Add a picture**
and **Change picture**. In phone instructions, draw the Share control the reader is looking for:
the upward arrow leaving a square on iPhone and iPad, or the three connected dots on Android.
On Manage, place a brick-red outline warning triangle beside **Access needs attention** and
**Removal needs attention** so the organiser can pick out rows that need follow-up.

To draw a new symbol, add a named path to [the shared Icon component](../app/components/icon.tsx).
Draw on its 24 × 24 grid with about two units of breathing room. Match the parcel mark’s 1.9-unit
stroke, use rounded ends and joins, and let the surrounding text supply the ink colour. Check the
outline at its rendered size of 16 CSS pixels. Place it beside a visible label inside the same link,
button or status. The component hides the drawing from assistive technology so the words are heard
once. Check wrapped rows on a phone and preserve the full touch target on controls.

### Imagery

The family selector uses
[`public/shared-assets/parcel-table.webp`](../public/shared-assets/parcel-table.webp), a purpose-built editorial
still life with year-round wrapping materials. It is faded beneath the family’s gift tags and remains
a decorative CSS background, so it does not add redundant alternative text. It has no marketing copy:
the family names are the useful content. Keep it shallow enough that the start of the active wishlist
is visible in the first viewport.

On wider screens, use the available horizontal space as a working surface rather than scaling the
image up. Let the active list use the main column and keep its add form in a taped, sticky side panel.
Collapse this to a natural single-column reading order on smaller screens.

New imagery should be natural, asymmetrical and materially believable. Avoid readable text, logos,
Christmas-only motifs, glossy catalogue lighting and perfect 3D-rendered parcels. Optimise assets to
WebP before committing them.

## A distinctive family identity

Keep the visual language recognisably Family Wishlist:

- warm paper, kraft, evergreen, sage and brick tones;
- crisp, grounded layers instead of glowing or glassy effects;
- editorial compositions with varied rhythm rather than repeated feature-card grids;
- gift tags, ruled rows and rectangular controls in place of generic pills;
- plain family language grounded in real actions;
- honest product evidence and imagery; and
- icons used only when they add recognition or orientation.

Intentional asymmetry and tactile detail should always strengthen legibility and keyboard use.

## Content voice

Copy is plain, warm British English. Describe what the family is doing, not how the product is
modelled. Prefer “wish”, “gift”, “family” and “I’m getting this” to system language such as claim,
recipient, priority, resource, workspace, role or permission. Empty states should be reassuring and
specific. Avoid forced whimsy: one human phrase is enough.

Project and product documentation uses the same confident voice. Lead with what works, the benefit
to a family and the clear route forward. Frame boundaries as purposeful focus, safeguards as trust
features and resilience as continuity. Keep warnings direct where an action can affect data or
privacy, while pairing each one with the safe action the reader can take.

Describe Workers AI as product-detail assistance, enrichment or completion—not as a fallback. It is a
positive capability that turns a link into a better editable draft. Reserve “fallback” for genuine
resilience behaviour such as a manual form remaining available when another service cannot respond.

## Accessibility and interaction

- Use semantic headings, regions, lists, navigation and ordinary HTML forms.
- Maintain visible keyboard focus on every interactive element.
- Keep controls at least 44 CSS pixels high where they are primary touch targets.
- Do not rely on colour alone for priority, selection or claim state.
- Respect reduced-motion preferences.
- Preserve progressive enhancement: core list and claim actions must work without client JavaScript.
- Check both a 390-pixel mobile viewport and a 1280-pixel desktop viewport before release.

The design should continue to meet WCAG AA. Automated checks are a floor; long names, long wish
titles, expanded forms, empty lists and multiple family members all need visual review.
