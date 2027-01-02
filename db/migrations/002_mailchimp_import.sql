-- Mailchimp audience move, and a separate welcome step.
--
-- Imported people keep their original signup time and source (consent record)
-- and their opt-out status. They never get the welcome email automatically:
-- the site adds a contact to the Brevo welcome list only for its own signups.
-- review_note marks a row Skyler should decide on (e.g. joined in Mailchimp,
-- no welcome email on record).
ALTER TABLE subscribers
  ADD COLUMN signup_at       timestamptz,  -- original signup time (Mailchimp OPTIN_TIME); site rows use consent_at
  ADD COLUMN source_detail   text,         -- where the import says they came from, e.g. "Hosted Signup Form"
  ADD COLUMN imported_from   text,         -- 'mailchimp' for rows the audience move created; NULL for site signups
  ADD COLUMN imported_at     timestamptz,
  ADD COLUMN welcome_sent_at timestamptz,  -- when the site added them to the Brevo welcome list
  ADD COLUMN review_note     text;

CREATE INDEX subscribers_review_idx ON subscribers (id) WHERE review_note IS NOT NULL;
