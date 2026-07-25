# Google Sheet → Firestore auto-sync (server-side)

This makes lead capture work like a real app: whenever a row is added to your
Google Sheet, a Google Apps Script running on Google's servers writes it into
Firestore automatically — **no need to open the app or press Sync**. It detects
the Name / Phone / Email columns wherever they are, skips duplicates,
round-robin assigns each lead to an Executive, and sends the push notification.

The script lives in [`SheetToFirestore.gs`](./SheetToFirestore.gs).

---

## Step 1 — Create a Firebase service account

The script needs permission to write to Firestore.

1. [Firebase Console](https://console.firebase.google.com/) → your project
   (`teravistacrm`) → ⚙️ **Project settings** → **Service accounts**.
2. Click **Generate new private key** → **Generate key**. A JSON file downloads.
3. Open that JSON. You need two values:
   - `client_email` → e.g. `firebase-adminsdk-xxxx@teravistacrm.iam.gserviceaccount.com`
   - `private_key` → the long `-----BEGIN PRIVATE KEY-----\n...` string.

> Keep this file secret — it grants write access to your database.

## Step 2 — Add the script to your sheet

1. Open your leads Google Sheet.
2. **Extensions → Apps Script**.
3. Delete the placeholder `Code.gs` contents and paste in all of
   [`SheetToFirestore.gs`](./SheetToFirestore.gs).
4. Fill in the `CONFIG` block at the top:
   ```js
   FIREBASE_PROJECT_ID: 'teravistacrm',
   SERVICE_ACCOUNT_EMAIL: 'firebase-adminsdk-xxxx@teravistacrm.iam.gserviceaccount.com',
   SERVICE_ACCOUNT_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\n....\n-----END PRIVATE KEY-----\n',
   SHEET_NAME: '',      // '' = first tab, or put the tab name
   HAS_HEADER: true,    // false if your sheet has no header row
   COLUMNS: {           // exact header names of the ONLY 3 columns to import;
     NAME: 'full_name', // every other column in the sheet is ignored
     PHONE: 'phone_number',
     EMAIL: 'email',
   },
   TRIGGER_MINUTES: 1,  // how often to check for new rows
   ```
   `COLUMNS` values are matched to your header row exactly (case / spaces /
   underscores are ignored). Leave a value `''` to auto-detect that one instead.
   Paste the private key exactly as it appears in the JSON (with the `\n`
   sequences — the script converts them).
5. **Save** (💾).

## Step 3 — Authorise & install the trigger

1. In the Apps Script editor, choose the function **`setup`** in the toolbar
   dropdown and click **Run**.
2. Google asks for authorization → **Review permissions** → pick your Google
   account → **Advanced** → **Go to <project> (unsafe)** → **Allow**.
   (It says "unsafe" only because it's your own unpublished script.)
3. That's it. `setup` installs a trigger that runs every `TRIGGER_MINUTES` and
   does an immediate first sync. Check **Executions** (left sidebar) to see runs.

## Step 4 — Deploy the Firestore rule (once)

The script and the round-robin counter write to a `meta` document. Deploy the
updated [`firestore.rules`](../firestore.rules) (it now includes a `meta` rule):
Firebase Console → **Firestore Database → Rules → Publish**.

---

## How to test

1. **Add a row** to your Google Sheet with a name, a phone number and an email.
   Example (any column order works):
   | Full Name | Email ID | Contact Number |
   |-----------|----------|----------------|
   | Test Lead | test.lead@example.com | 98765 43210 |
2. Wait up to `TRIGGER_MINUTES` (default ~1 minute). Or, to test instantly, open
   the Apps Script editor, select **`syncNewLeads`**, and click **Run**.
3. Open the app → Admin → **Manage Leads**. "Test Lead" appears, assigned to an
   Executive. (Pull to refresh / re-open the tab if you don't see it yet — the
   app reads Firestore when the screen loads.)
4. Check the assigned **Executive** account: the lead shows in **My Leads** and,
   on a physical device, a push notification arrives.

### Verifying edge cases
- **Different column order** — move Name to the 3rd column, or rename headers to
  `Customer`, `Mobile`, `Mail`. It still maps correctly.
- **No header row** — set `HAS_HEADER: false`; columns are inferred from the data
  (emails by `@`, phones by digits, names as text).
- **Duplicates** — add the same phone/email again; it is skipped (check the
  **Executions** log: `Imported 0 new lead(s)`).

### Watching logs
Apps Script editor → **Executions** shows every trigger run and any errors.
`View → Logs` shows `Logger.log` output (how many leads imported, skipped, etc.).

### Re-importing everything
The script remembers the last processed row. To force a full re-scan (e.g. after
changing the sheet), run **`setup`** again — it resets the cursor.

---

## Syncing more than one spreadsheet

The sync can pull from several workbooks at once. `SHEET_ID` is the primary sheet;
list any **additional** spreadsheet ids in `SHEET_IDS`:

```js
SHEET_IDS: [
  '1CdD30haQEfMWtuAr31k4FDUPynz6n7Nr7jadbWkIy9g', // second workbook
],
```

- **Every tab** of every listed workbook is scanned, and **tabs added later
  (3rd, 4th, …) are picked up automatically** — no reconfiguration. Each tab gets
  its own `crm_synced` marker column and its own column auto-detection, so tabs
  with different headers (e.g. `Name/Phone/Mail` vs `Name/Phone/Email`) all work.
- **Dedup is global** — the same person appearing in two sheets creates one lead.
- **Access:** share each added spreadsheet with the script's Google account with
  **Editor** access (it writes the marker column). View-only is not enough.

### Ignoring a sheet's existing backlog (sync only new rows)

To onboard a workbook that already has months of rows you *don't* want flooding the
CRM — importing only rows added from now on — add its id to
**`BASELINE_ON_FIRST_SIGHT`** as well:

```js
SHEET_IDS:               ['1CdD30…'],
BASELINE_ON_FIRST_SIGHT: ['1CdD30…'],
```

The first time the sync sees each tab of that workbook, it stamps all current rows
as already-synced and imports **nothing**; only rows added afterwards sync. This
happens automatically for the tabs present today **and any tab added later**, so a
new 3rd/4th tab's pre-existing content is ignored too, with no manual step.

- If a flagged workbook lacks Editor access, its tabs are **skipped** (the backlog
  is never imported) until access is granted — check **Executions** for a `⚠️` log.
- Leave a workbook **out** of `BASELINE_ON_FIRST_SIGHT` to import all its rows
  (the default, e.g. the Meta Ads `SHEET_ID`).
- `baselineSheet2()` is an optional manual re-baseline helper; it is not needed for
  normal onboarding.

---

## Notes
- The in-app **Manage Leads → Sync** button still works for a manual, on-demand
  import (it uses the same column detection). The Apps Script is the always-on
  automation; the button is a fallback.
- The app doesn't need to be open for the sync to happen — it runs entirely on
  Google's servers.
- Only **Name, Phone, Email** are captured, exactly as requested.
