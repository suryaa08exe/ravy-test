# Firebase security verification

The application uses Firebase Authentication (verified email only), Cloud
Firestore and optional Cloud Storage. Do not point this test suite at a real
project. It expects the Firebase Emulator Suite using `demo-ravy-local`.

From the project root, install **Firebase CLI**, `firebase`, and
`@firebase/rules-unit-testing` as QA-only dependencies in a separate test
directory, and use the CLI with Java 21 or newer (subject to the CLI version's
requirements). If the dependencies are outside the repository, set
`RAVY_FIREBASE_TEST_DEPS` to the directory containing their `package.json`
and `node_modules`:

```sh
firebase emulators:exec --project demo-ravy-local --only firestore,storage \
  'node firebase-tests/rules.test.cjs'
```

These policies deny owner access to another owner’s records and do not trust
any role entered in a profile. An authorized Firebase administrator must set
the `ravyAdmin: true` custom claim server-side on an independently verified
account; never distribute project credentials or private data with the app.
Admin review and public listing projection are a single Firestore
transaction. A private owner modification puts an approved listing back
into review and withdraws its public projection in the same transaction.

Photos are private. Only verified owners or confirmed moderators can read
them through the SDK, and owners cannot edit bytes at an existing object key
or remove objects still attached to a listing. Client apps must not include
`getDownloadURL()` or share Firebase download-token URLs. The public
projection does not include photo paths or owner UIDs. Current rollout is
account and listing management; any later public photo feature needs a
separate reviewed route that takes down access on listing withdrawal.

There is no public enquiry creation rule. A future server must use a
trusted writer; if contact information becomes needed, store it separately
and don't send it in owner-visible documents. No Firestore rule grants
anonymous write access.

Before any real release, deploy production rules and indexes to the correct
project, confirm email reaches the intended recipient, test a separate owner
and moderator, and verify that no unpublished listing or contact detail can
be read signed out. Enable optional Storage only after reviewing its
[Firebase billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
and delegating the Firestore access needed by Storage Security Rules. For
browser getBlob/getBytes access, limit bucket CORS to RAVY's approved
origins using [Firebase download documentation](https://firebase.google.com/docs/storage/web/download-files).
