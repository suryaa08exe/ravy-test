# Launch checklist

- Keep the preview private until Abhay approves public access. A public platform link for vendor callbacks can work before a custom domain is connected.
- List only owner-approved businesses in web/data.js. Never import the lead sheet as listings. Supply id, title, group (housing/food), kind, city (navi-mumbai/mumbai/pune), area, colleges (campus IDs), price, summary, details, and any owner-approved +91 phone/whatsapp. Set approved:true only after confirmation. Use trackedPhone only after confirming live call routing on that listing. Call clicks do not establish a paid referral.
- Events require organizer/source links, absolute date with timezone, and accurate venue and registration terms. Past events are hidden, and a known expired registration link is suppressed.
- This build does not collect payments or store lead or browsing information on a RAVY backend.
- Real Email/Google/Phone auth code lives in web/auth.js, but all three are disabled until verified. Set up a RAVY-owned Firebase project and Web App with public config. Turn on email/password (verification and password reset), Google OAuth, and optionally Phone with billing authorization, India SMS regions, and reCAPTCHA. Add the private preview and final public domains as Firebase authorized domains. Test each method with an authorized account on the intended hostname, then only turn on the tested method in web/auth-config.js. Do not store private keys or passwords anywhere in the build.
- Verify any custom domain in the registrar and Sites, and run a guest browser check after permission to go public. Add a public support address once Abhay supplies or approves it. Google Search Console verification and indexing come after public access.

## First vendor callback

- Four of the seven owners contacted asked to see a live website first. Start with those four once an approved public link works on a signed-out phone; keep the broader three-city directory.
- The existing Campus OS responder form remains a temporary fallback only until the RAVY portal is tested and enabled. Follow [the deployment guide](DEPLOY.md) for the cutover. Never expose the form response destination or import old leads as public listings.
- Suggested text for Abhay to send himself: “Hi, it’s Abhay from RAVY. Here’s the website we spoke about: [public link]. Would you like me to send a draft of your listing for you to approve?”
- Confirm the price, inclusions, photos, public contact, and permission to publish. Agree any referral terms separately. Use an approved business contact, not an unapproved personal address.
- Pune Startup Fest 2027 is held back pending confirmation of the public attendee dates. Mood Indigo displays external visitor pass dates, not the full festival run.
