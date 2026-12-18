-- Batch caps (Skyler, Dec 18): each product sells from a batch of a set size.
-- Skyler sets the size in /admin/. Shoppers never see the number; when the
-- batch is used up the product shows "Sold out" and checkout refuses it.
-- Units taken are counted from orders (lib/batches.mjs), so there is no
-- counter to drift: paid, fulfilled and shipped orders count, and so do
-- pending checkouts under 24 hours old (Stripe's session lifetime), which
-- holds stock while someone pays.
CREATE TABLE batches (
  product_slug text PRIMARY KEY,
  cap          integer NOT NULL CHECK (cap >= 0),
  started_at   timestamptz NOT NULL DEFAULT now(),  -- orders before this belong to an earlier batch
  note         text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_items_slug_idx ON order_items (product_slug);
