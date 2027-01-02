-- Hyphi shop: email list and orders. Neon (Postgres 16).
-- Apply in order with `npm run db:migrate` (needs DATABASE_URL). Each file runs once;
-- schema_migrations records what has run.

CREATE EXTENSION IF NOT EXISTS citext;

-- ── Email list ──────────────────────────────────────────────────────────────
-- Neon is the record of who signed up and what they agreed to. Brevo only sends.
CREATE TABLE subscribers (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email            citext NOT NULL UNIQUE,        -- stored trimmed + lowercase
  status           text   NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'confirmed', 'unsubscribed', 'bounced', 'erased')),
  source           text   NOT NULL DEFAULT 'site'
                   CHECK (source IN ('site', 'footer', 'product', 'checkout', 'instagram', 'event', 'import')),
  interests        text[] NOT NULL DEFAULT '{}',  -- product slugs they asked about
  tags             text[] NOT NULL DEFAULT '{}',  -- mirrors Brevo tags: subscriber, customer, ...
  consent_at       timestamptz,                   -- when they asked to join (form submit / checkout box)
  consent_ip       inet,
  consent_ua       text,
  confirm_token_hash bytea,                       -- sha256 of the emailed token; the token itself is never stored
  confirm_sent_at  timestamptz,
  confirmed_at     timestamptz,
  unsubscribed_at  timestamptz,
  brevo_contact_id bigint,
  brevo_synced_at  timestamptz,
  erased_at        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscribers_status_idx ON subscribers (status);
CREATE UNIQUE INDEX subscribers_token_idx ON subscribers (confirm_token_hash) WHERE confirm_token_hash IS NOT NULL;

-- ── Orders ──────────────────────────────────────────────────────────────────
CREATE TABLE orders (
  id                          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stripe_checkout_session_id  text NOT NULL UNIQUE,
  stripe_payment_intent_id    text UNIQUE,
  livemode                    boolean NOT NULL DEFAULT false,
  email                       citext,
  status                      text NOT NULL DEFAULT 'pending'
                              CHECK (status IN ('pending', 'paid', 'fulfilled', 'shipped', 'cancelled', 'refunded')),
  newsletter_opt_in           boolean NOT NULL DEFAULT false,
  currency                    text NOT NULL DEFAULT 'usd',
  subtotal_cents              integer NOT NULL DEFAULT 0,
  shipping_cents              integer NOT NULL DEFAULT 0,
  tax_cents                   integer NOT NULL DEFAULT 0,
  total_cents                 integer NOT NULL DEFAULT 0,
  refunded_cents              integer NOT NULL DEFAULT 0,
  shipping_name               text,
  shipping_address            jsonb,
  shipping_service            text,           -- what the buyer picked, e.g. "USPS Ground Advantage"
  tracking_number             text,
  tracking_carrier            text,
  notes                       text,
  cancel_reason               text,
  paid_at                     timestamptz,
  shipped_at                  timestamptz,
  confirmation_email_at       timestamptz,    -- set once, before sending: guards against double emails
  shipping_email_at           timestamptz,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_status_idx ON orders (status, created_at DESC);
CREATE INDEX orders_email_idx ON orders (email);

CREATE TABLE order_items (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id         bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_slug     text NOT NULL,
  product_name     text NOT NULL,
  config           jsonb NOT NULL DEFAULT '{}',  -- customizer choices, e.g. {"color": "pink"}
  description      text,                          -- human summary of config at time of sale
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0)
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

-- ── Webhook idempotency ─────────────────────────────────────────────────────
-- One row per provider event id. processed_at stays NULL until the handler
-- finishes, so a crash mid-way lets the provider's retry run it again.
CREATE TABLE stripe_events (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stripe_event_id  text NOT NULL UNIQUE,
  type             text NOT NULL,
  livemode         boolean NOT NULL DEFAULT false,
  payload          jsonb NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now(),
  processed_at     timestamptz,
  error            text
);
CREATE INDEX stripe_events_type_idx ON stripe_events (type, received_at DESC);

CREATE TABLE brevo_events (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key        text NOT NULL UNIQUE,           -- Brevo sends no event id; we derive one
  event            text NOT NULL,
  email            citext,
  payload          jsonb NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now()
);

-- ── updated_at ──────────────────────────────────────────────────────────────
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER subscribers_touch BEFORE UPDATE ON subscribers FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER orders_touch      BEFORE UPDATE ON orders      FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
