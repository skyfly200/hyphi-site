-- Print queue: one row per plate to print. lib/print.mjs makes the rows from
-- paid orders and print/recipes.mjs, and is the only writer.

-- ── Filament on hand ────────────────────────────────────────────────────────
-- Grams go down as prints finish. `slot` is the AMS Lite slot, when loaded.
CREATE TABLE print_filaments (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  color      text NOT NULL,                  -- a key of COLORS in print/recipes.mjs
  name       text NOT NULL,                  -- as on the roll, e.g. "Inland True Red"
  material   text NOT NULL,
  grams_left numeric(8, 1) NOT NULL CHECK (grams_left >= 0),
  slot       integer UNIQUE CHECK (slot BETWEEN 1 AND 4),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Print files Skyler has approved for orders ──────────────────────────────
CREATE TABLE print_files (
  sha256      text PRIMARY KEY,
  name        text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now()
);

-- ── Jobs ────────────────────────────────────────────────────────────────────
CREATE TABLE print_jobs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_item_id bigint REFERENCES order_items (id) ON DELETE CASCADE,  -- NULL: a test print
  piece         integer NOT NULL DEFAULT 1,     -- which one of the item's quantity
  part          text NOT NULL,                  -- part id in the recipe; 'none' when the product has no recipe
  product_slug  text NOT NULL,
  title         text NOT NULL,
  spec          jsonb NOT NULL,                 -- everything the slicer needs, fixed when the job is made
  printer       text NOT NULL,
  color         text,
  material      text,
  plate         text,
  state         text NOT NULL DEFAULT 'queued'
                CHECK (state IN ('held', 'queued', 'slicing', 'ready', 'printing', 'done', 'failed', 'cancelled')),
  hold          text CHECK (hold IN ('manual', 'test', 'filament', 'no-file', 'printer')),
  priority      integer NOT NULL DEFAULT 0,
  slice_tries   integer NOT NULL DEFAULT 0,
  print_tries   integer NOT NULL DEFAULT 0,     -- prints that went wrong
  seconds       integer,                        -- estimate from the recipe, then from the slicer
  grams         numeric(8, 2),
  sliced        jsonb,                          -- { sha256, layers, slicer, warnings } of the finished file
  error         text,
  claimed_at    timestamptz,
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'held') = (hold IS NOT NULL)),
  UNIQUE (order_item_id, piece, part)           -- making jobs twice makes them once
);
CREATE INDEX print_jobs_open_idx ON print_jobs (printer, state, priority DESC, id);
CREATE TRIGGER print_jobs_touch BEFORE UPDATE ON print_jobs FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER print_filaments_touch BEFORE UPDATE ON print_filaments FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ── The helper on the PC ────────────────────────────────────────────────────
-- Its key opens the print queue and nothing else. Only the hash is stored.
CREATE TABLE print_helpers (
  token_hash   bytea PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);
