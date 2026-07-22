/**
 * De-duplicate the `leads` collection by phone number.
 * Keeps ONE lead per phone; the rest are deleted.
 *
 * Keep-rule (per phone): the lead with the most follow-up activity, then the
 * most-progressed status, then the earliest createdAt. (So real work is never
 * lost — the copy an executive actually worked on is the one kept.)
 *
 * DRY RUN by default — prints what it WOULD do, deletes nothing.
 * To actually delete, run:   node dedupeLeads.js --apply
 *
 * Only touches `leads`. `cpLeads` (channel-partner leads) are left alone.
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: cert(require('./serviceAccount.json')) });
const db = getFirestore();

const APPLY = process.argv.includes('--apply');

const norm = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
};
const toMs = (t) => (t && t.toMillis ? t.toMillis() : (t && t._seconds ? t._seconds * 1000 : 0));
const statusRank = (s) => ({ New: 0, Contacted: 1, Qualified: 2, 'Site Visit': 3, Won: 4, Lost: 4 }[s] ?? 0);

// Returns the array sorted best-keeper-first.
const rankKeepers = (arr) =>
  [...arr].sort((a, b) => {
    const fa = (a.followUpHistory || []).length, fb = (b.followUpHistory || []).length;
    if (fb !== fa) return fb - fa;                       // more follow-ups first
    const sa = statusRank(a.status), sb = statusRank(b.status);
    if (sb !== sa) return sb - sa;                       // more progressed first
    return toMs(a.createdAt) - toMs(b.createdAt);        // earliest first
  });

(async () => {
  const snap = await db.collection('leads').get();
  const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const byPhone = {};
  let noPhone = 0;
  leads.forEach((l) => {
    const p = norm(l.phone);
    if (!p) { noPhone++; return; }
    (byPhone[p] = byPhone[p] || []).push(l);
  });

  const groups = Object.entries(byPhone).filter(([, a]) => a.length > 1);
  let toDelete = 0;

  console.log(`\n${APPLY ? 'APPLYING' : 'DRY RUN'} — leads=${snap.size}, no-phone(skipped)=${noPhone}, duplicate phones=${groups.length}\n`);

  const deletions = [];
  for (const [phone, arr] of groups) {
    const ranked = rankKeepers(arr);
    const keep = ranked[0];
    const drop = ranked.slice(1);
    toDelete += drop.length;
    console.log(`phone ${phone}`);
    console.log(`   KEEP   ${String(keep.name).padEnd(20)} followups=${(keep.followUpHistory||[]).length} status=${keep.status||'-'} assignedTo=${keep.assignedTo||'-'} id=${keep.id}`);
    drop.forEach((d) => {
      console.log(`   delete ${String(d.name).padEnd(20)} followups=${(d.followUpHistory||[]).length} status=${d.status||'-'} assignedTo=${d.assignedTo||'-'} id=${d.id}`);
      deletions.push(d.id);
    });
  }

  console.log(`\nSummary: would delete ${toDelete} duplicate lead(s), keeping ${groups.length} unique.`);

  if (!APPLY) {
    console.log('\nDRY RUN only — nothing deleted. Re-run with  --apply  to delete the above.\n');
    process.exit(0);
  }

  console.log('\nDeleting...');
  let done = 0;
  // Firestore batch (max 500 per batch)
  for (let i = 0; i < deletions.length; i += 400) {
    const batch = db.batch();
    deletions.slice(i, i + 400).forEach((id) => batch.delete(db.collection('leads').doc(id)));
    await batch.commit();
    done += Math.min(400, deletions.length - i);
    console.log(`  deleted ${done}/${deletions.length}`);
  }
  console.log('\nDone. (The leadIndex will self-correct; new duplicates are already blocked.)\n');
  process.exit(0);
})();
