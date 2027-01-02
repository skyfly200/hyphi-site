-- The stock switch of each roll of filament (products/filaments.js).
-- A roll with no row here keeps the stock that the library says.
CREATE TABLE filament_stock (
  roll_id    text PRIMARY KEY,
  in_stock   boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
