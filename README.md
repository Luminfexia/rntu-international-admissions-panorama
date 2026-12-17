# RNTU International Admissions — Panorama

Open **index.html** in a browser for a local review, with the other files in the same folder. The review copy includes the complete responsive page, native programme accordions, the official RNTU campus video and a dedicated enquiry form. The HTML also runs on static hosting for review. Live enquiry delivery needs the PHP handler and an approved destination.

## Host the page

1. Serve the page and its assets over HTTPS at the approved location, for example **/international-admissions/** on the university site. Use PHP 8.1 or later with cURL, PDO SQLite and mbstring. Keep the handler at the same origin as the page. If using a shared or multi-instance platform, ensure the form handler uses persistent storage with SQLite-compatible locking.
2. Set the canonical URL and **og:url** to the final public URL. Replace the relative **og:image** in index.html with the absolute HTTPS URL of **assets/rntu1-building-social.jpg**. Add the final URL to the university sitemap after approval. Protect a hosted review with staging access controls while approvals are pending.
3. Set the following environment variables for the web process. Keep the webhook credentials and the database outside the public web directory.

| Variable | Purpose |
| --- | --- |
| RNTU_PAGE_ORIGIN | Exact HTTPS origin with scheme and host only, such as https://rntu.ac.in |
| RNTU_ENQUIRY_WEBHOOK | HTTPS endpoint approved by RNTU to accept and route leads to its inbox or CRM |
| RNTU_ENQUIRY_TOKEN | Bearer token issued for the webhook |
| RNTU_ENQUIRY_DB | Absolute SQLite file path in an existing private, writable directory |

The handler posts JSON with a bearer token and an **Idempotency-Key**. The receiver should use that key to deduplicate retries and return a 2xx response only after accepting the enquiry for durable delivery. Payload fields are **request_id**, **source**, **full_name**, **email**, **phone**, **country**, **qualification**, **programme**, **preferred_intake**, **message**, **contact_consent** and **consent_version**. The page reports success after a 2xx acknowledgement by the configured receiver. The SQLite table stores recent request IDs, delivery state, timestamps and a hashed network address for deduplication and rate limiting. The handler prunes those records on subsequent requests after 24 hours.

The form includes client and server validation, a honeypot and rate limiting. If the server is behind a reverse proxy, configure the web server to populate **REMOTE_ADDR** from the trusted proxy so visitors do not share a rate limit. Test a staging enquiry and confirm delivery in the approved inbox or CRM.

## Advertising measurement

Set **metaPixelId**, **googleAdsId** and **googleAdsConversionLabel** in **tracking-config.js** using RNTU’s approved IDs. These are public tag identifiers. The page loads tags only after the visitor allows optional advertising tags and exposes Privacy Settings in the footer. Admissions contact permission is requested independently on the enquiry form.

A consented visit sends a page-view signal. An acknowledged enquiry sends Meta **Lead** and the configured Google Ads conversion event. The page sends no enquiry fields to either tag. Build the visitor audience and exclude converters in the respective advertising platforms. Verify the approved consent wording, tag behavior and audience rules in the actual accounts before launching campaigns.

## Items for RNTU review before publication

- Confirm the Africa Scholarship Programme wording, the applicable intake and the eligibility terms. The preview uses the brief’s “up to 75%” wording with the committee and final approval conditions. The 2027 block invites enquiries while the intake status is reviewed.
- Approve the public campus images and official campus video for reuse on this page, or provide approved replacements. Supply the nine student profiles and approved written/video testimonials. The preview shows labelled fictional profiles and written testimonials. Replace the demo entries with approved content before publication. The 2026 card links to the official orientation story.
- Confirm international programme availability, durations and eligibility. The preview groups enquiries by level and links to the official admissions catalogue.
- Confirm international contact details, the consent wording, the CRM or inbox routing and the Meta and Google Ads identifiers. The form links to official RNTU enquiry and email alternatives when local delivery is unavailable.
- Verify the production URL and complete an end-to-end browser, inbox or CRM, and tag-account check before going live.

## Media sources

- [Official RNTU logo](https://rntu.ac.in/public/uploads/images/logo.png)
- RNTU1.jpeg, supplied for this project, is used for the hero and social preview. RNTU2.jpeg, supplied alongside it, is used for the About RNTU video poster.
- [About RNTU](https://www.youtube.com/watch?v=l6om5aIgOUE) is published on the university’s YouTube channel.
- [Natural Earth public-domain country boundaries](https://www.naturalearthdata.com/about/terms-of-use/) supplied the decorative Africa map.

