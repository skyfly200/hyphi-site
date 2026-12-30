# hyphi-site

Static site for [hyphi.art](https://hyphi.art), deployed on Netlify. No build step: `index.html` is the homepage and each product page lives at `products/<slug>/index.html`, sharing `products/product.css` and `products/product.js`.

## Name changes

`/names/` ties each old product name to its new one. `names/names.json` is the one place to set:

- `changed`: the day the new names go live (`YYYY-MM-DD`). Set it on launch day. Until then the page shows a dashed "the date we set at launch".
- `new`: a product's new name. Empty means not chosen yet, and the page and the product page say "New name to come".

To set or change a product's new name everywhere people see it, run one command. It writes `names.json`, the pages, the emails and the catalog:

```
node scripts/set-name.mjs glow-flora-home "Hyphi Example"
```

Product codes, page addresses and the name a light sends to the Hub app keep the old words on purpose: carts, orders, saved designs, links and the Hub app use them.

`names/names.js` also adds one line under each product page's title: "Now called ..." while the title has the old name, and "Formerly ..." once the title has the new one. Run `npm test` after a change.

## Product pages

- **Photos:** each `<li data-src="images/NN.jpg" data-label="...">` in a page's `.thumbs` list is one photo slot. Drop a file at that path and it shows up; until then the slot renders a placeholder naming the file it expects.
- **3D explorer:** set `data-model="models/<name>.glb"` (and optionally `data-poster`) on the page's `.media` div to get a Photos/3D toggle. `<model-viewer>` loads from the CDN only when someone opens 3D.

## Shop (Stripe, test mode)

Prices, options and product status live in `products/catalog.json`. `products/shop.js` renders the buy box/customizer and cart; `netlify/functions/checkout.mjs` re-prices the cart from the same catalog and opens Stripe Checkout; `netlify/functions/stripe-webhook.mjs` captures payment and records orders in Neon. Live Stripe keys are refused until `testMode` is `false` in the catalog **and** `SHOP_LIVE=true` is set in Netlify. Full plan, env vars and launch checklist: [docs/shop-plan.md](docs/shop-plan.md).

- Run tests: `npm test` (no dependencies; the functions call the Stripe REST API with `fetch`)
- Run locally with functions: `npx netlify dev` (needs `STRIPE_SECRET_KEY=sk_test_...` in `.env`)
- Product video: drop the film at `media/hyphi-product.mp4` (see `media/README.md`).

## Sign-ups (Neon + Brevo)

The homepage form and every `data-signup="<product-slug>"` button post to `/api/subscribe`. The person gets a confirm link (double opt-in); after they confirm, the site adds them to the Brevo list, and Brevo's welcome automation takes over. The product slug is saved as an interest (`subscribers.interests` in Neon, `INTERESTS` in Brevo), so a launch email can go to just the people waiting on that product.

- New product pages: give the button `data-signup="<new-slug>"`. Nothing else changes.
- Other entry points: any button can use `data-signup`; pages other than product pages also need `product.css`/`product.js`, and `data-signup-name` sets the name in the modal title.
- Brevo setup and the welcome and launch templates: [email/brevo/README.md](email/brevo/README.md). Flow details: [docs/shop-plan.md](docs/shop-plan.md#orders-and-email).
