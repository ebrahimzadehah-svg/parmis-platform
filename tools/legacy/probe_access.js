/* Legacy Baseline Testing only. Run in the console of the synthetic legacy
   build opened as ?as=<user>. Set ids to the values printed by
   setup_access_fixture.js. Reports: effective permissions, which units the UI
   lets the user open and which menus it shows, and what the same browser
   session can read directly from the database (bypassing the UI). */
(async () => {
  const ids = { A: '<project A id>', B: '<project B id>', H: '<head office id>' };
  await new Promise(r => setTimeout(r, 1200));
  const E = typeof umEffMe === 'function' ? umEffMe() : null;
  const res = { me: S.me.id, owner: S.me.owner, eff: E ? { mods: E.mods, sc: E.sc, cf: E.cf, job: E.job } : null, units: {} };
  for (const [k, id] of Object.entries(ids)) {
    let o = false; try { o = !!openProject(id); } catch (e) { o = 'err'; }
    await new Promise(r => setTimeout(r, 900));
    const cur = S.P && S.P.id === id;
    res.units[k] = { open: o, mods: cur ? tlMods().map(m => m.id + ':' + m.items.filter(i => { try { return tlItemOk(i); } catch (e) { return false; } }).length) : [] };
  }
  const db = await window.claude.use('db');
  const sn = await db.collection('projects').get();
  const acl = (await db.doc('acl/v1').get()).data();
  res.rawRead = { projectDocs: sn.size, aclPeople: Object.keys(acl.people || {}).length,
    hqAccountingInReach: sn.docs.map(d => d.data()).some(d => d.pid === ids.H && d.part === 'meta' && /"acc"/.test(d.s || '')) };
  console.log(JSON.stringify(res));
})();
