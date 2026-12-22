-- Saved designs, pre-orders and personal sign-in for the shop admin.

-- ── Designs ─────────────────────────────────────────────────────────────────
-- One row per distinct customer design. The id is made from the content (product,
-- engine, settings), so the same design saved twice is one row, and a row never
-- changes: an edit is a new design. `engine` names the generator version that
-- drew it, because a later generator can grow a different shape from the same seed.
-- Rows hold no name, email or address. lib/designs.mjs writes them;
-- products/design-schema.json says which settings each product has.
CREATE TABLE designs (
  id             text PRIMARY KEY,
  product_slug   text NOT NULL,
  product_name   text NOT NULL,
  schema_version integer NOT NULL,
  engine         text NOT NULL,
  settings       jsonb NOT NULL,               -- machine values, e.g. {"seed": "0x1f", "solid": "cube"}
  details        jsonb NOT NULL DEFAULT '[]',  -- the same, readable, as shown when it was saved: [{key, label, text, role}]
  fingerprint    text,                         -- sha256 the seed grows from (null when the product has no seed)
  share_count    integer NOT NULL DEFAULT 0,   -- times someone copied its link
  cart_count     integer NOT NULL DEFAULT 0,   -- times someone put it in a cart
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now()
);
-- The brand's own terms for each product, set in the database and not in this
-- public repo: line, form, electronics, design (collection) and mount. NULL
-- means not decided. They go into the design file.
CREATE TABLE product_terms (
  product_slug text PRIMARY KEY,
  line         text,
  form         text,
  electronics  text,
  design       text,
  mount        text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX designs_recent_idx ON designs (last_seen_at DESC);
CREATE INDEX designs_product_idx ON designs (product_slug, last_seen_at DESC);

ALTER TABLE order_items
  ADD COLUMN design_id text REFERENCES designs (id),
  ADD COLUMN preorder  boolean NOT NULL DEFAULT false;  -- the product was on pre-order when it was bought
CREATE INDEX order_items_design_idx ON order_items (design_id) WHERE design_id IS NOT NULL;

-- ── Pre-orders ──────────────────────────────────────────────────────────────
-- A paid order with a pre-order item waits until Skyler releases it; then it
-- joins the orders to pack.
ALTER TABLE orders ADD COLUMN preorder_released_at timestamptz;

-- ── Admin sign-in ───────────────────────────────────────────────────────────
-- Personal accounts for /admin/. Passwords are stored as scrypt hashes; session
-- and setup tokens as sha256. A setup link (db/admin-invite.mjs) works once.
CREATE TABLE admin_users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  failed_logins integer NOT NULL DEFAULT 0,
  locked_until  timestamptz,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE admin_sessions (
  token_hash bytea PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX admin_sessions_user_idx ON admin_sessions (user_id);
CREATE TABLE admin_invites (
  token_hash bytea PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
