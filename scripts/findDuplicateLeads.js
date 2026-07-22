// Diagnostic: find leads that share a phone number (why some show twice).
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: cert(require('./serviceAccount.json')) });
const db = getFirestore();

const norm = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
};

(async () => {
  const [leadsSnap, cpSnap] = await Promise.all([
    db.collection('leads').get(),
    db.collection('cpLeads').get(),
  ]);

  const all = [];
  leadsSnap.forEach((d) => {
    const x = d.data();
    all.push({ id: d.id, coll: 'leads', name: x.name, phone: norm(x.phone), assignedTo: x.assignedTo || null });
  });
  cpSnap.forEach((d) => {
    const x = d.data();
    all.push({ id: d.id, coll: 'cpLeads', name: x.leadName, phone: norm(x.leadPhone), assignedTo: x.assignedTo || null });
  });

  const byPhone = {};
  all.forEach((l) => { if (l.phone) (byPhone[l.phone] = byPhone[l.phone] || []).push(l); });
  const dups = Object.entries(byPhone).filter(([, arr]) => arr.length > 1);

  console.log(`leads=${leadsSnap.size}  cpLeads=${cpSnap.size}`);
  console.log(`phones appearing more than once: ${dups.length}\n`);

  // Highlight the ones where BOTH copies are assigned to the SAME executive
  // (those are the ones an executive sees twice).
  let sameExec = 0;
  dups.forEach(([phone, arr]) => {
    const assigned = arr.filter((a) => a.assignedTo);
    const execs = [...new Set(assigned.map((a) => a.assignedTo))];
    const doubleForOneExec = assigned.length > 1 && execs.length === 1;
    if (doubleForOneExec) sameExec++;
    console.log(`phone ${phone}${doubleForOneExec ? '  <-- same executive sees this twice' : ''}`);
    arr.forEach((a) => console.log(`   ${a.coll.padEnd(8)} ${String(a.name).padEnd(18)} assignedTo=${a.assignedTo} id=${a.id}`));
    console.log('');
  });
  console.log(`Duplicate phones assigned twice to the SAME executive: ${sameExec}`);
  process.exit(0);
})();
