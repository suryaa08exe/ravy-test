# Launch RAVY on Vercel and Firebase

## Ownership and costs

- Create a **private** GitHub repository named `ravy` under Abhay's GitHub
  account or an organization Abhay explicitly selects. Start with a fresh
  history; do not import the older Site's Git history or private records.
- [Import that GitHub repository into Vercel](https://vercel.com/docs/git/vercel-for-github)
  using only that repository's access. Use a RAVY-controlled Vercel team.
  [The Hobby plan is for non-commercial personal use](https://vercel.com/docs/plans/hobby);
  don't launch the business there without an eligible plan. Do not change the
  domain or start a paid plan without approval.
- The Firebase account and project must belong to RAVY. Firestore has a
  [no-cost quota](https://firebase.google.com/docs/firestore/quotas).
  [Firebase Storage requires Blaze billing](https://firebase.google.com/support/releases);
  leave storage disabled unless approved. The first paid-feature decision is
  separate from GitHub access. Don't keep photos as base64 Firestore documents.

## Set up Firebase before enabling sign-up

1. Create a RAVY-owned project in the [Firebase Console](https://console.firebase.google.com/).
   Choose a Firestore location deliberately; don't pick a region implicitly if
   the owner has a data-location preference. Create the default Firestore
   database in protected mode. Register a Web app.
2. Enable Email/Password in **Authentication → Sign-in method**. Add the exact
   verification preview/production domain to **Authentication → Settings →
   Authorized domains**. Don't enable Google or phone login without testing
   those methods separately. Require verified email before owner data writes.
3. Deploy `firestore.rules` and any included indexes to the correct project
   before you enable owner registration. Leave photo storage off unless RAVY
   approved Blaze and deployed the Storage rules and CORS configuration.
   Never use test-mode allow-all rules.
4. Set `ravyAdmin: true` only on an explicitly approved, verified Firebase
   Auth user, using the [Admin SDK from a trusted environment](https://firebase.google.com/docs/auth/admin/custom-claims).
   Preserve other existing claims when granting or revoking access. Do not set
   this from a browser, let owners set it, or upload a service-account JSON to
   GitHub or chat. A moderator cannot approve their own listing. Refresh the
   moderator's session after a role change.
5. Add the **public Firebase Web App configuration** as Vercel environment
   values using the variable names in `.env.example`. For the first test, set
   `RAVY_OWNER_PORTAL_ENABLED=test`. Direct portal routes will be available on
   the configured deployment but the homepage's legacy registration link
   won't be switched. No server-side Firebase secret is needed for these owner
   workflows.

## Test before switching

- Run `npm test`, followed by the included Firebase rules emulator tests.
- On the actual deployment, sign up and verify an email, save an owner profile
  and draft, and review it using a separate approved moderator account. Confirm
  by a trusted read that only the approved listing appears in the public
  Firestore collection. An owner edit must withdraw the old approved record
  and requeue that listing. Verify that a second owner cannot access the first
  owner's private data and an anonymous visitor cannot read either profile.
- Test phones and desktops, site routes, legacy RAVY callbacks, events, the
  college directory and Smart Living PG's masked call state. Test photo
  upload and limited access only if enabled. Public binary photo delivery is
  not enabled in the Firebase transition. Delete or withdraw QA entries.
- After the checks, set `RAVY_OWNER_PORTAL_ENABLED=true` and deploy. Confirm the
  new homepage CTA and an approved, real owner listing from a signed-out
  browser. Switch a custom domain only once the deploy is healthy. Keep the
  current RAVY site and callback records intact until any separate data
  migration has been mapped and authorized.

The Vercel build uses `npm run build`, static assets in `public-build`, and a
small entry point for the existing HTML pages and guided support. Support
callbacks temporarily hand off to the existing RAVY site; the older private
inbox is not copied. Student enquiry collection and student login remain
off. Firebase stores owner profiles and listings; students don't need an
account to browse.
