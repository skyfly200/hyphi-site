# Brevo marketing emails

Brevo sends Hyphi's newsletter email. Neon (the site's database) is the record of
who signed up. The site adds a person to the Brevo list only after they click the
confirm link (double opt-in), so everyone on the list has agreed to receive email.

Order and shipping emails are not here. The site builds them in
`netlify/functions/lib/emails.mjs` and sends them through Brevo's transactional API.

## Files

| File | Use in Brevo |
| --- | --- |
| `welcome.html` | Welcome email. The automation sends it when a contact is added to the list. |
| `launch.html` | Product launch campaign. Replace each `[...]` before you send. |

Text is from the 2026-12-17 drafts. The first subject option is the `<title>`.
Other options:

- Welcome: "You're in. First light soon." / "Hyphi (HY-fee), like hyphae. Welcome."
- Launch: "First light: [Product]" / "[Product], batch of [N], now at hyphi.art"

## Set up Brevo (one time)

1. **Sender and domain.** Senders, Domains and Dedicated IPs: add `hyphi.art`. Add the
   SPF, DKIM and DMARC records Brevo shows at Porkbun. Add the sender
   hello@hyphi.art (Skyler decided Dec 18) and verify it.
2. **Lists.** Contacts, Lists: make two lists.
   - "Hyphi updates": everyone who may get campaigns. Put its ID in `BREVO_LIST_ID`.
   - "Hyphi welcome": only new site signups. Put its ID in `BREVO_WELCOME_LIST_ID`.
     The site adds a person here once, when they confirm. People moved over from
     Mailchimp never go on this list, so they don't all get a welcome email.
3. **Contact attributes.** Contacts, Settings: add `SOURCE` (text), `INTERESTS` (text) and
   `CUSTOMER` (boolean). The site fills them in.
4. **Welcome automation.** Automations, new automation, trigger "Contact added to a list",
   select the "Hyphi welcome" list (not "Hyphi updates"). Add the step "Send an email"
   with the output of `node scripts/brevo-email.mjs welcome` (Design: "Paste your code").
   Activate the automation.
5. **Webhook back to the site.** Settings, Webhooks: add a marketing webhook for the
   events Unsubscribed, Hard bounce and Marked as spam. Use the URL
   `https://hyphi:<BREVO_WEBHOOK_TOKEN>@hyphi.art/api/brevo-webhook`, where
   `<BREVO_WEBHOOK_TOKEN>` is the value of that Netlify variable (Brevo sends it as basic
   auth). A webhook made through Brevo's API with `auth.type: bearer` works too.
6. **API key.** SMTP and API, API keys: make a key and put it in the Netlify variable
   `BREVO_API_KEY`. Do not put it in this repo.

## Tone

Sparse. Send only when there is something really cool to share (Skyler, 2026-12-22).
Say how to leave in every email. `{{ unsubscribe }}` is Brevo's one-click link; people
can also use https://hyphi.art/unsubscribe/.

## Mailing address (blocks every marketing email until set)

The law needs a postal address in every marketing email footer. The plan is a PO Box.
There is none yet, and none is needed until a newsletter goes out (decided 2026-12-22).
Set the address in Netlify only, never in this repo. Until the Netlify variable `MAIL_FOOTER_ADDRESS` holds it, `scripts/brevo-email.mjs` refuses to
build the welcome or launch email, and the admin page shows campaigns as blocked.
Paste only that script's output into Brevo, never the raw templates.

    MAIL_FOOTER_ADDRESS="PO Box 123, Boulder, CO 80301" node scripts/brevo-email.mjs welcome > welcome-ready.html
    MAIL_FOOTER_ADDRESS="..." node scripts/brevo-email.mjs launch --set "Product=GlowFlora Clip" --set "Price=\$30" ... > launch-ready.html

The script also refuses while any `[placeholder]` is left.

## Moving the Mailchimp audience

1. In Mailchimp, export the audience (Audience, Export audience) and unzip it outside
   this repo. The repo is public: never commit the export. Keep a copy in Drive.
2. Dry run: `node db/import-mailchimp.mjs <export folder> --flag-since 2026-12-17`.
   It prints the counts by status and the people with no welcome on record. If you have
   the list of who did get a welcome, use `--welcomed that.csv` instead of `--flag-since`.
3. Check the counts match Mailchimp's, then run it again with `--write` and `DATABASE_URL`.
4. The admin page lists the flagged people under "Needs your decision". Send welcome
   or Dismiss each one. Nothing goes out on its own.
5. With `BREVO_WELCOME_LIST_ID` set, press Resync to Brevo to put the confirmed people
   on "Hyphi updates". Unsubscribed and cleaned people stay in Neon only.

## Before each campaign

- Send a test to a Gmail address and an iPhone.
- The Brevo free plan allows 300 emails a day, shared between campaigns and order
  emails. For a list larger than about 250, send in batches on several days (the admin
  page shows how many days) or upgrade the plan.
