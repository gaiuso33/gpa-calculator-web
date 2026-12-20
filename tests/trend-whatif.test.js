const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./load-app');

const sem = (id, name, grade, unit = '3', scale = '5.0') => ({ id, name, scale, savedAt: '2026-01-01', courses: [{ title: name, code: '', unit, grade }] });

describe('Trend.series (#15)', () => {
  test('is oldest-first with a running CGPA, one scale only', () => {
    const app = loadApp();
    // stored newest-first
    app.Storage.saveSemesters([sem('c', 'Y2S1', 'C'), sem('x', 'Other', 'A', '3', '4.0'), sem('b', 'Y1S2', 'B'), sem('a', 'Y1S1', 'A')]);
    const pts = app.Trend.series('5.0', 'all');
    assert.equal(JSON.stringify(pts.map(p => p.name)), JSON.stringify(['Y1S1', 'Y1S2', 'Y2S1']));
    assert.equal(JSON.stringify(pts.map(p => p.gpa)), JSON.stringify([5, 4, 3]));
    assert.equal(JSON.stringify(pts.map(p => p.cgpa)), JSON.stringify([5, 4.5, 4]));
  });

  test('weights the running CGPA by units and skips semesters with nothing gradable', () => {
    const app = loadApp();
    app.Storage.saveSemesters([sem('c', 'Empty', ''), sem('b', 'Big', 'C', '6'), sem('a', 'Small', 'A', '2')]);
    const pts = app.Trend.series('5.0', 'all');
    assert.equal(JSON.stringify(pts.map(p => p.name)), JSON.stringify(['Small', 'Big']));
    assert.equal(pts[1].cgpa, (2 * 5 + 6 * 3) / 8);
  });

  test('svg lists every semester and describes the trend for screen readers', () => {
    const app = loadApp();
    const svg = app.Trend.svg([{ name: 'A <b>', gpa: 3, cgpa: 3 }, { name: 'B', gpa: 4, cgpa: 3.5 }], 5, '5.0 Scale');
    assert.match(svg, /role="img"/);
    assert.match(svg, /GPA went from 3\.00 to 4\.00/);
    assert.ok(!svg.includes('<b>'), 'names are escaped');
  });
});

describe('WhatIf (#15)', () => {
  test('delta is the rounded difference from the real GPA', () => {
    const { WhatIf } = loadApp();
    WhatIf.baseline = 3.5;
    assert.equal(WhatIf.delta(3.8), 0.3);
    assert.equal(WhatIf.delta(3.0), -0.5);
  });

  test('autosave is suppressed while active and resumes after', () => {
    const app = loadApp();
    const courses = [{ title: 'A', code: '', unit: '3', grade: 'A' }];
    app.WhatIf.active = true;
    assert.equal(app.Draft.save(courses, '5.0'), false);
    assert.equal(app.store.gpapro_draft, undefined);
    app.WhatIf.active = false;
    assert.equal(app.Draft.save(courses, '5.0'), true);
  });
});
