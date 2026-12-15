# Selling on hyphi.art: plan

Status: draft, Stripe in **test mode**. Nothing goes live or merges without Skyler.

## Shape of it

The site stays a static Netlify site with no build step. Selling adds three things:

1. **`products/catalog.json`** is the one place prices, statuses and options live. Pages read it to render the buy box; the checkout function reads the same file to price the cart. The browser never sends a price.
2. **Netlify Functions** (`netlify/functions/`):
   - `POST /api/checkout` validates the cart against the catalog and creates a **Stripe Checkout** session (hosted payment page, so no card data touches our code). Shipping address, shipping rate and optional Stripe Tax are set there.
   - `POST /api/stripe-webhook` verifies Stripe's signature, then captures or releases each finished checkout's card hold (see "Card hold, then capture" below) and records paid orders (logs for now; Stripe's dashboard is the order book).
   - `GET /api/order-status` runs the same capture step for the success page, so the buyer sees right away whether they were charged.
3. **Front end** (`products/shop.js`): customizer, cart drawer (localStorage), checkout hand-off, success page that shows whether the order was charged, cancel page, test-mode banner.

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
- `STRIPE_WEBHOOK_SECRET` = `whsec_...` (add an endpoint at `https://<site>/api/stripe-webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`). **Required:** the webhook is what captures payment when a buyer closes the tab before the success page loads. Without it, those holds expire and the order is never charged.
- `STRIPE_AUTOMATIC_TAX` = `true` only once Stripe Tax is set up in the same Stripe mode (see Sales tax below). If it is on before that, Stripe refuses to open the checkout.
- `SHOP_LIVE` = leave unset until launch
- `STRIPE_PUBLISHABLE_KEY` = `pk_test_...` (same Stripe page as the secret key; it must be the same mode)
- `EASYPOST_API_KEY` = the **Test** key (EasyPost dashboard, Account Settings > API Keys)
- `SHIP_PACKAGING_CENTS` = packing cost added into shipping, in cents: one number for all products, or JSON by product slug, for example `{"glow-flora-clip": 90}` (that value is an example). Kept in Netlify because it is a cost. Unset means no packing cost is added.
- `SHIP_FROM_ZIP` = the ZIP code parcels ship from (needed for live rates). Optional: `SHIP_FROM_STREET1`, `SHIP_FROM_CITY`, `SHIP_FROM_STATE`, `SHIP_FROM_NAME`. These stay in Netlify, not in this repo, because the repo is public.

Test card: 4242 4242 4242 4242, any future date, any CVC.

## Calculated shipping

Checkout uses Stripe's embedded form on `/checkout/` (`ui_mode: form`), not the hosted page, because only the embedded form and Elements can change shipping options after the buyer types an address.

1. `/api/checkout` creates the session with one $0 "enter your address" shipping placeholder and returns its client secret.
2. When the address is complete, `checkout/checkout.js` calls `/api/shipping-options` through Stripe's `runServerUpdate`.
3. That function reads the cart back from Stripe (not from the browser), builds one parcel from each product's `ship` sizes in the catalog, asks EasyPost for rates (with customs data outside the US), and replaces the session's shipping options with up to `maxOptions` rates: the cheapest, then faster ones. Packing is built into each rate: the order's packing cost from `SHIP_PACKAGING_CENTS` (one box per order, so its highest product cost, once) plus `handling` (0) is added to each. There is no separate handling fee (Skyler, Dec 15).
4. There is no flat-rate fallback. If EasyPost isn't set up, doesn't answer, or has no rate for the address, the function expires the Stripe session so the $0 placeholder can't be paid. The buyer sees a plain message for what went wrong and a button to start over, and nothing is charged.
5. If step 2 never runs (script blocked, network drop, someone driving Stripe.js by hand), the card hold below catches it.

### Card hold, then capture

Sessions are created with `payment_intent_data.capture_method=manual`, so finishing checkout only holds the amount on the card. `netlify/functions/lib/settle.mjs` then checks the shipping the buyer ended up with:

- an EasyPost rate (metadata `source: easypost`), more than $0, quoted for the same country and postal code the order ships to: **capture**, and the buyer gets Stripe's receipt.
- anything else, including the $0 placeholder: **cancel** the PaymentIntent, which releases the hold. The buyer is never charged and the success page says so.

It runs from the webhook and from `/api/order-status` (the success page), whichever comes first, and is safe to run twice. If neither runs, Stripe drops the hold after about 7 days and nothing is charged. Payment methods that can't hold funds (ACH and other bank debits) aren't offered by Checkout while manual capture is on, which is fine for this shop.

### Messages the buyer can see

| Code | When | What the buyer reads (short) |
|---|---|---|
| `unavailable` | EasyPost down, timed out, not configured, or Stripe update failed | shipping calculator isn't answering, try again in a few minutes |
| `address` | EasyPost rejects the address or has no rate for it | check the street, city and postal code |
| `country` | address outside `shipping.countries` | we only ship to (list) right now |
| `expired` | the session timed out | start over, cart is still saved |
| `cart` | the cart can't be read or priced | start over |

The checkout page also covers Stripe.js being blocked (asks to allow js.stripe.com), being offline, and an empty cart. Every shipping error ends with nothing charged and a button to start over.

Notes:

- Creating an EasyPost shipment only quotes a rate. Nothing here buys a label or spends money.
- Customs data is sent uncertified (`customs_certify: false`) because a quote needs no signature. Buying a real label later needs a signer.
- Every `ship` size, weight, HS code and the country list are placeholders until real parcels are weighed.
- Apple Pay and Google Pay buttons (Express Checkout) don't work with dynamic shipping, so they are not shown.
- Test it on a deploy preview with the Stripe and EasyPost **test** keys before anything else.

## Sales tax

Stripe Tax works out sales tax from the buyer's shipping address and adds it on top of the price (`tax_behavior: exclusive` on every item and shipping rate, in `lib/session.mjs` and `lib/shipping.mjs`). Tax shows as its own line in the embedded form, on the success page and in the order summary.

The code is ready. These steps are Skyler's, in the Stripe Dashboard, first in test mode:

1. Settings > Tax: accept Stripe Tax and its pricing, and enter the head office address.
2. Pick the preset product tax code and the preset shipping tax code from Stripe's list. The catalog can override one product with `"taxCode": "txcd_..."`, and shipping with `shipping.taxCode`. The code does not guess codes.
3. Add a registration for each place the shop collects tax (Colorado at first). Stripe charges no tax where there is no registration.
4. In Netlify, set `STRIPE_AUTOMATIC_TAX=true` for deploy previews, then test a checkout to a Colorado address.
5. Repeat steps 1 to 3 in live mode before launch.

The Colorado and Boulder sales tax licenses are Skyler's to file. Stripe Tax calculates tax; it does not file returns.

## Before launch: decisions for Skyler

- Real prices (all marked `"placeholder": true`), option names (Clip filament colors and finish prices, Home bloom prices and pots), shipping countries.
- Sales tax: decided Dec 15, Stripe Tax (see Sales tax).
- Shipping countries: decided Dec 15, US and Canada only. Other countries wait on a customs plan.
- Handling fee: decided Dec 15, none. Packing cost is added into the shipping rate instead.
- Smart Sprout: decided Dec 15, coming soon with no checkout until a real board quote sets the price.
- GlowFlora Home: decided Dec 15, coming soon with no checkout until a full product revision (circuit board, case, stem manufacturing).
- Fulfilment: who gets notified per order (email from the webhook, Mailchimp tag for buyers, packing slip).
- Returns/warranty and shipping policy pages (Stripe Checkout can link to them).
- Inventory limits for hand-built runs (the webhook can decrement a count in Netlify Blobs).

## Next PRs

1. Order notifications + inventory caps (Netlify Blobs) from the webhook.
2. Policy pages (shipping, returns, privacy) linked from Checkout and the footer.
3. Port the 3D viewer from `3d-products` onto product pages and drive it from `hyphi:configure`.
4. Smart Sprout options beyond shape once the prototype settles (stem, controller, diffuser).
5. Product video: drop the render at `media/hyphi-product.mp4`; slots on the homepage and each product page pick it up.
