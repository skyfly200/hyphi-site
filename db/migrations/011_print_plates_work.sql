-- Two-color prints, several pieces on one plate, and the hand work on each piece.

ALTER TABLE print_jobs ADD COLUMN accent text;                 -- the second color, a key of COLORS
ALTER TABLE print_jobs ADD COLUMN accent_grams numeric(8, 2);  -- its part of `grams`
ALTER TABLE print_jobs ADD COLUMN run bigint;                  -- jobs on one plate share this: the id of the first of them
CREATE INDEX print_jobs_run_idx ON print_jobs (run) WHERE run IS NOT NULL;

-- ── Hand work done ──────────────────────────────────────────────────────────
-- One row per finished step of one piece. The steps are in print/recipes.mjs.
CREATE TABLE work_steps (
  order_item_id bigint NOT NULL REFERENCES order_items (id) ON DELETE CASCADE,
  piece         integer NOT NULL CHECK (piece > 0),
  step          text NOT NULL,
  done_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_item_id, piece, step)
);

-- Minutes one piece takes at a step, as Skyler timed it. No row: not known yet.
CREATE TABLE work_times (
  step       text PRIMARY KEY,
  minutes    numeric(6, 1) NOT NULL CHECK (minutes > 0 AND minutes <= 600),
  updated_at timestamptz NOT NULL DEFAULT now()
);
