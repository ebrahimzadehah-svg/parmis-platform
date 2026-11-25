/* Legacy Baseline Testing only (ADR-005). Run in the browser console of the
   synthetic legacy build opened as ?as=owner, on an empty database.
   Creates: sample project A, project B, a test head office, the 13 suggested
   roles, and 5 fictional users scoped to project A (except fin: all units).
   Uses the legacy app's own functions (home.sample, addProject, tl.mkoff,
   um.seed, umMut), so the result is what the UI would produce. */
(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await ACT['home.sample'](); await wait(800);
  const A = S.P.id;
  addProject(newProject({ name: 'پروژه‌ی دوم ساختگی (بتا)', code: 'DEMO-B' })); await wait(800);
  const B = S.idx.projects.find(p => p.name.includes('بتا')).id;
  ACT['tl.mkoff'](); await wait(800);
  const H = S.idx.projects.find(p => p.kind === 'office').id;
  openProject(H); await wait(1000);
  ACT['um.seed'](); await wait(500);
  const U = { pm: 'u_SYNTHPM000000000000001', fin: 'u_SYNTHFIN00000000000001', sup: 'u_SYNTHSUP00000000000001', emp: 'u_SYNTHEMP00000000000001', ext: 'u_SYNTHEXT00000000000001' };
  const plan = { pm: { roles: ['pm'], sc: { m: 'sel', u: [A] } }, fin: { roles: ['finm'], sc: { m: 'all', u: [] } },
    sup: { roles: ['sup'], sc: { m: 'sel', u: [A] } }, emp: { roles: ['emp'], sc: { m: 'sel', u: [A] } }, ext: { roles: ['ext'], sc: { m: 'sel', u: [A] } } };
  umMut('e', a => { Object.keys(plan).forEach(k => { a.people[U[k]] = Object.assign({ name: k + ' (ساختگی)', email: k + '@example.test', role: 'custom', views: {}, rp: [], ap: [], typ: k === 'ext' ? 'con' : 'emp' }, plan[k]); }); }, 'تنظیم کاربران آزمایشی');
  await wait(800);
  console.log(JSON.stringify({ A, B, H }));
})();
