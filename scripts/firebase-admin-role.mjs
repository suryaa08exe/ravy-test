// Run only from an owner-controlled shell using Application Default Credentials.
// npm install --no-save --package-lock=false firebase-admin
// node scripts/firebase-admin-role.mjs <project-id> <verified-admin-email> grant|revoke
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [, , projectId, email, operation] = process.argv;
if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) ||
    !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !['grant', 'revoke'].includes(operation)) {
  throw new Error('Usage: firebase-admin-role.mjs <project-id> <verified-admin-email> grant|revoke');
}
const app = initializeApp({projectId, credential: applicationDefault()});
const auth = getAuth(app);
const user = await auth.getUserByEmail(email);
if (operation === 'grant' && (!user.emailVerified || user.disabled))
  throw new Error('Admin grants require an active, verified account.');
const claims = {...(user.customClaims||{})};
if (operation === 'grant') claims.ravyAdmin = true;
else delete claims.ravyAdmin;
await auth.setCustomUserClaims(user.uid, claims);
const check = await auth.getUser(user.uid);
if ((check.customClaims?.ravyAdmin === true) !== (operation === 'grant')) throw new Error('Admin claim did not verify.');
console.log('Admin role verified. Refresh the affected account session.');
