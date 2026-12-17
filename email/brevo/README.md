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
   (for example hello@hyphi.art) and verify it.
2. **List.** Contacts, Lists: make a list named "Hyphi updates". Put its ID in the Netlify
   variable `BREVO_LIST_ID`.
3. **Contact attributes.** Contacts, Settings: add `SOURCE` (text), `INTERESTS` (text) and
   `CUSTOMER` (boolean). The site fills them in.
4. **Welcome automation.** Automations, new automation, trigger "Contact added to a list",
   select the list from step 2. Add the step "Send an email" with `welcome.html`
   (Design: "Paste your code"). Activate the automation.
5. **Webhook back to the site.** Settings, Webhooks: add a marketing webhook for the
   events Unsubscribed, Hard bounce and Marked as spam. Use the URL
   `https://hyphi:<BREVO_WEBHOOK_TOKEN>@hyphi.art/api/brevo-webhook`, where
   `<BREVO_WEBHOOK_TOKEN>` is the value of that Netlify variable (Brevo sends it as basic
   auth). A webhook made through Brevo's API with `auth.type: bearer` works too.
6. **API key.** SMTP and API, API keys: make a key and put it in the Netlify variable
   `BREVO_API_KEY`. Do not put it in this repo.

## Before each campaign

- Replace `[MAILING ADDRESS]` in the footer with the postal address (needed by law).
- Send a test to a Gmail address and an iPhone.
- The Brevo free plan allows 300 emails a day, shared between campaigns and order
  emails. For a list larger than about 250, plan the send or upgrade the plan.
