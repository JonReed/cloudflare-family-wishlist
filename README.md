<p align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="Family Wishlist gift mark">
</p>

<h1 align="center">Family Wishlist</h1>

<p align="center">
  <strong>For your favourite people.</strong><br>
  A private, open-source wishlist for your family. Share ideas and plan gifts together.
</p>

<p align="center">
  <a href="#why-cloudflare"><img src="docs/assets/runs-on-cloudflare.svg" height="20" alt="Runs on Cloudflare®"></a>
  <a href="https://github.com/JonReed/cloudflare-family-wishlist/releases/latest"><img src="https://img.shields.io/github/v/release/JonReed/cloudflare-family-wishlist?style=flat-square&amp;label=release&amp;color=24483E" height="20" alt="Latest stable release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-24483E?style=flat-square" height="20" alt="MIT licence"></a>
</p>

<p align="center">
  <a href="docs/DEPLOYMENT.md"><strong>Set up your own</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#install-with-codex">Install with Codex</a>
  &nbsp;&middot;&nbsp;
  <a href="docs/USER_GUIDE.md">Family guide</a>
  &nbsp;&middot;&nbsp;
  <a href="https://familywishlist.org/">Website</a>
  &nbsp;&middot;&nbsp;
  <a href="docs/DEVELOPMENT.md">Develop locally</a>
</p>

<p align="center">
  <a href="https://familywishlist.org/"><img src="docs/assets/wishlist-overview.jpg" width="1200" alt="Family Wishlist showing gift-tag family navigation, a paper wishlist and its add form"></a>
</p>

## How it works

Everyone in your family gets a list. A wish only needs a name, whether it’s a book, a homemade cake
or a day out. Anyone in the family can add to any list and edit or remove wishes they can see.

- **Save an idea.** Paste a shop link, use your phone’s Share menu or add a wish by hand. Check the
  suggested name, picture and price before saving. You can add notes and put favourites first.
- **Plan a gift.** Choose **I’ll get this** to reserve a wish, then **Mark as bought** when you’ve
  got it. The family can coordinate without showing reservations or purchases on the recipient’s
  signed-in list.
- **Invite guests.** Share one or more lists with friends or relatives. Anyone with the link can
  reserve gifts without signing in. The link shows which gifts are reserved, even to the recipient.

### Who can see a wish?

New wishes start on **Everyone**. That includes the person the gift is for, the rest of the family
and anyone with a sharing link for that list. Wishes you add to your own list stay on **Everyone**.

If you’re adding headphones to Sam’s list as a surprise, change **Visible to** before saving.

- **Family except Sam** lets the rest of the family see the headphones. Sam and guests can’t see them.
- **Only you** keeps the idea to yourself.

By default, only the person who added the idea can show it to Sam or hide it again. Under
**Manage → Family settings**, the organiser can let other family members do this for wishes they
can see. **Only you** ideas stay private.

The organiser can also choose whether new wishes show who added them and set the currency for new
prices. The default is GBP. Existing prices keep their original currency.

See the [family guide](docs/USER_GUIDE.md) for sharing links, invitations and everyday use.

## Set up your own

Follow the [step-by-step installation guide](docs/DEPLOYMENT.md) or [install with Codex](#install-with-codex).
You’ll need GitHub and Cloudflare accounts. The guide covers Windows, macOS and Linux. A typical
household can use Cloudflare’s free plans and the included `workers.dev` address.

The organiser adds each person’s email address under **Manage**. Their list is ready before they
first sign in. The organiser shares the site address privately and Cloudflare Access emails the
sign-in code. Only invited addresses can sign in.

### Updates

Install from `stable` for the [latest tested release](https://github.com/JonReed/cloudflare-family-wishlist/releases/latest).
Development happens on `main`, so features described here may be ahead of the published release.

- [Manual updates](docs/MANUAL_UPDATES.md) let you choose when to install a release.
- [Automatic updates](docs/AUTOMATIC_UPDATES.md) are optional. Once enabled, GitHub schedules a
  check for new releases every six hours.

Already running Family Wishlist? [Check your update options](docs/UPDATES.md) before changing
your setup, especially if you use an older updater.

## Why Cloudflare?

Your family runs its own copy in your Cloudflare account. Cloudflare hosts the app and database
and handles sign-in, so you can leave your home computer switched off. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
provides short-term recovery. Keep [independent backups](docs/BACKUP_RESTORE_UPGRADE.md) too.

When you paste a link, the app looks for product details published by the shop. If those are
missing, [Browser Run](https://developers.cloudflare.com/browser-run/) can load the page and
[Workers AI](https://developers.cloudflare.com/workers-ai/) can help fill in the gaps. You can
always enter the details yourself. Prices aren’t converted between currencies.

Cloudflare processes requests to host and protect the site. The app adds no advertising, analytics
scripts or affiliate codes. Shop links you paste may already contain tracking parameters.
See [hosting allowances and limits](docs/CLOUDFLARE_OPERATIONS.md#what-cloudflare-provides) and
[why the project uses Cloudflare](docs/ARCHITECTURE.md#why-cloudflare).

## Install with Codex

Give this prompt to Codex or another coding assistant with terminal access and, ideally, browser
control. The repository includes an [installation skill](.agents/skills/wishlist-install/SKILL.md).

```text
Install Family Wishlist for my household from the latest tested release at
https://github.com/JonReed/cloudflare-family-wishlist (the stable branch).
Read the checkout's AGENTS.md and docs/AGENT_INSTALLATION.md and follow the
wishlist-install skill if supported. Inspect existing setup before creating anything.
Ask together for the missing Cloudflare account choice, organiser email, desired
Worker name and automatic/manual update choice. Explain the resources and get my
approval once, then do the terminal and browser setup yourself within that scope.
Use the existing setup commands in explicit-input mode where supported.
Do not ask me to discover resource IDs, edit JSON, interpret API errors or copy
routine commands between tools. Pause only for choices you cannot infer, missing
authority, private sign-in/consent/token entry, or checks that need my email code.
Use free plans and a workers.dev address. Preserve my existing resources and data.
Verify the deployed app and the chosen update connection. Record progress privately
so we can resume. Tell me what passed and which checks are still waiting.
```

Complete account sign-in and consent yourself. Enter the scoped API token at the hidden terminal
prompt and email codes on the sign-in page. Keep both out of chat. See the
[agent installation guide](docs/AGENT_INSTALLATION.md) to resume an interrupted setup.

## Local development

Use [Node.js 24](https://nodejs.org/en/download) and npm 11 or newer. Node.js 22.22 or newer is
also supported. You can run the app locally without Cloudflare credentials.

Run each command from the root of your checkout. If a command fails, stop and check the
[development guide](docs/DEVELOPMENT.md) before retrying that step.

1. Install the dependencies.

   ```sh
   npm ci
   ```

   **Done when** npm finishes without an error and the `node_modules` folder exists.

2. Prepare the local database.

   ```sh
   npm run db:migrate:local
   ```

   **Done when** Wrangler applies the migrations or reports there are none to apply.

3. Start the development server.

   ```sh
   npm run dev
   ```

   **Done when** the terminal shows a local address. Leave the server running.

4. Open that address in your browser.

   **Done when** your wishlist opens with a local test identity. Wrangler keeps local data in
   `.wrangler/`, separate from your family’s deployment.

## Project documentation

- [Product](docs/PRODUCT.md) and [design](docs/DESIGN.md) cover family workflows, wording and accessibility.
- [Architecture](docs/ARCHITECTURE.md) explains how React Router, Cloudflare Workers, D1 and Access
  fit together and where the app enforces privacy.
- [Development](docs/DEVELOPMENT.md) covers tests, quality checks and common changes.
  Coding assistants should start with [AGENTS.md](AGENTS.md).
- [Cloudflare operations](docs/CLOUDFLARE_OPERATIONS.md) covers allowances, deployments and custom domains.
- [Release channels](docs/RELEASES.md) and [installation checks](docs/FRESH_DEPLOYMENT_ACCEPTANCE.md)
  explain how to verify a release or a fresh setup.

## Open source and contributions

Family Wishlist is [MIT licensed](LICENSE). Issues and ideas are welcome.
[CONTRIBUTING.md](CONTRIBUTING.md) explains how to propose a change.

Thanks to [@b1g0af](https://github.com/b1g0af) for proposing and contributing
[gift idea visibility and reservation safeguards](https://github.com/JonReed/cloudflare-family-wishlist/pull/2).

Development tooling was supported by Furls Digital Ltd. See
[project stewardship and support](docs/STEWARDSHIP.md) for the precise relationship, development
process and optional Buy Me a Coffee link.

## Optional setup help

Follow the [free installation guide](docs/DEPLOYMENT.md), or ask
[Furls Digital Ltd for a setup quote](https://familywishlist.org/setup-help/). The software remains
free and the app and database run in your own Cloudflare account. The quote covers setup. Ongoing
maintenance, updates and support are agreed separately.

## Security

The [security review record](docs/SECURITY_REVIEW.md) documents AI-assisted source reviews, including
OpenAI Daybreak Blue, with exact commits, findings, fixes and verification limits. Consult that record
alongside the [release notes](https://github.com/JonReed/cloudflare-family-wishlist/releases/latest)
for the version you plan to run. Source reviews are not independent certification or a check of your
live Cloudflare configuration.

To report a suspected vulnerability privately, follow [SECURITY.md](SECURITY.md).

---

<sub>Family Wishlist is an independent project, not affiliated with or endorsed by Cloudflare, Inc.
Cloudflare and Cloudflare Workers are trademarks and/or registered trademarks of Cloudflare, Inc.
in the United States and other jurisdictions. The “Runs on Cloudflare” badge is a text-only platform
reference, not an official Cloudflare logo. See <a href="https://www.cloudflare.com/trademark/">trademark guidance</a>.</sub>
