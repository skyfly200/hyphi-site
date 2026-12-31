-- The show or hide switch of each product with a customizer (products/lineup.json).
-- A product with no row here is hidden.
CREATE TABLE product_shown (
  product_slug text PRIMARY KEY,
  shown        boolean NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
