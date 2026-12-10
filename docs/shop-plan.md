# Selling on hyphi.art: plan

Status: draft, Stripe in **test mode**. Nothing goes live or merges without Skyler.

## Shape of it

The site stays a static Netlify site with no build step. Selling adds three things:

1. **`products/catalog.json`** is the one place prices, statuses and options live. Pages read it to render the buy box; the checkout function reads the same file to price the cart. The browser never sends a price.
2. **Netlify Functions** (`netlify/functions/`):
   - `POST /api/checkout` validates the cart against the catalog and creates a **Stripe Checkout** session (hosted payment page, so no card data touches our code). Shipping address, shipping rate and optional Stripe Tax are set there.
   - `POST /api/stripe-webhook` verifies Stripe's signature and records paid orders (logs for now; Stripe's dashboard is the order book).
3. **Front end** (`products/shop.js`): customizer, cart drawer (localStorage), checkout hand-off, success/cancel pages, test-mode banner.

## Product status drives the page

| status | buy box | button |
|---|---|---|
| `available` | price, options, qty | Add to cart |
| `preorder` | same, Stripe page says it ships when built | Pre-order |
| `coming-soon` | customizer only, no price | Get updates (Mailchimp) |

Today: Clip `available`, Home and Smart Sprout `coming-soon`. Flip one line to open a product.

## Customizer

Options are data in the catalog (`swatch` or `choice` rows, each choice with an optional price `delta`). The current configuration lives in the URL hash so it can be shared (`/products/smart-sprout/#solid=icosa`), rides along into the cart and onto the Stripe line item, and fires a `hyphi:configure` event.

Smart Sprout's first option is the bloom shape, straight from the V2 LED flex work (tetra, cube, octa, dodeca, icosa; one LED per face). A small canvas preview draws the chosen solid with one glowing LED per face. When the prototype's 3D model exists, the `hyphi:configure` event is the hook for the scroll-driven viewer on the `3d-products` branch (`swapModel` / `swapTexture`).

## Going live (Skyler only)

The checkout function refuses `sk_live_` keys unless **both** switches are flipped:

1. `"testMode": false` in `products/catalog.json` (a reviewed commit), and
2. `SHOP_LIVE=true` in Netlify environment variables.

Netlify env vars to set (test values for now):

- `STRIPE_SECRET_KEY` = `sk_test_...` (Stripe dashboard, test mode, Developers > API keys)
- `STRIPE_WEBHOOK_SECRET` = `whsec_...` (add an endpoint at `https://<site>/api/stripe-webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`)
- `STRIPE_AUTOMATIC_TAX` = `true` only once Stripe Tax is set up
- `SHOP_LIVE` = leave unset until launch

Test card: 4242 4242 4242 4242, any future date, any CVC.

## Before launch: decisions for Skyler

- Real prices (all marked `"placeholder": true`), option names (Clip paper colours, Home bloom counts and pots), shipping countries and rates.
- Sales tax: Stripe Tax (0.5% per transaction) vs. manual.
- Fulfilment: who gets notified per order (email from the webhook, Mailchimp tag for buyers, packing slip).
- Returns/warranty and shipping policy pages (Stripe Checkout can link to them).
- Inventory limits for hand-built runs (the webhook can decrement a count in Netlify Blobs).

## Next PRs

1. Order notifications + inventory caps (Netlify Blobs) from the webhook.
2. Policy pages (shipping, returns, privacy) linked from Checkout and the footer.
3. Port the 3D viewer from `3d-products` onto product pages and drive it from `hyphi:configure`.
4. Smart Sprout options beyond shape once the prototype settles (stem, controller, diffuser).
5. Product video: drop the render at `media/hyphi-product.mp4`; slots on the homepage and each product page pick it up.
