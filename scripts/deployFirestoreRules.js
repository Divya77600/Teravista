/**
 * Deploy firestore.rules using the service account (no Firebase CLI / login).
 *
 * Creates a ruleset from ../firestore.rules, then points the live
 * `cloud.firestore` release at it. Requires the service account to have the
 * firebaserules permissions (Editor / Firebase Rules Admin).
 *
 *   node deployFirestoreRules.js
 */
const fs = require('fs');
const path = require('path');
const { GoogleAuth } = require('google-auth-library');

const serviceAccount = require('./serviceAccount.json');
const PROJECT_ID = serviceAccount.project_id;
const RULES_PATH = path.join(__dirname, '..', 'firestore.rules');
const API = 'https://firebaserules.googleapis.com/v1';

(async () => {
  const source = fs.readFileSync(RULES_PATH, 'utf8');

  const auth = new GoogleAuth({
    credentials: serviceAccount,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const client = await auth.getClient();
  const { token } = await client.getAccessToken();

  const call = async (method, url, body) => {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text}`);
    return text ? JSON.parse(text) : {};
  };

  // 1. Create a ruleset holding the compiled source.
  const ruleset = await call('POST', `${API}/projects/${PROJECT_ID}/rulesets`, {
    source: { files: [{ name: 'firestore.rules', content: source }] },
  });
  console.log('Created ruleset:', ruleset.name);

  // 2. Point the cloud.firestore release at the new ruleset (update if it
  //    already exists, otherwise create it).
  const releaseName = `projects/${PROJECT_ID}/releases/cloud.firestore`;
  try {
    await call('PATCH', `${API}/${releaseName}`, {
      release: { name: releaseName, rulesetName: ruleset.name },
    });
  } catch (e) {
    console.log('PATCH failed, trying create:', e.message);
    await call('POST', `${API}/projects/${PROJECT_ID}/releases`, {
      name: releaseName,
      rulesetName: ruleset.name,
    });
  }

  console.log(`\n✅ Deployed firestore.rules to project "${PROJECT_ID}".`);
  process.exit(0);
})().catch((e) => {
  console.error('\n❌ Deploy failed:', e.message);
  process.exit(1);
});
