-- Shipping labels bought from the admin page (lib/labels.mjs). One label per
-- order at a time. The shipment id is kept from the quote on, so a purchase
-- that was cut off is found again instead of bought twice.
ALTER TABLE orders ADD COLUMN label_shipment_id text;
ALTER TABLE orders ADD COLUMN label_url text;
ALTER TABLE orders ADD COLUMN label_service text;
ALTER TABLE orders ADD COLUMN label_cents integer;
ALTER TABLE orders ADD COLUMN label_qr_url text;
ALTER TABLE orders ADD COLUMN label_bought_at timestamptz;
