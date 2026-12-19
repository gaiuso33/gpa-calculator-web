'use strict';
/* Whole-record transcript (GitHub #10). */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app;
beforeEach(() => { app = loadApp(); });

const course = (unit, grade, code = '', title = 'Course') => ({ id: Math.random().toString(36), title, code, unit: String(unit), grade });
const save = (name, courses, scale = '5.0') =>
  app.Storage.addSemester(name, courses, app.Calculator.calculate(courses, scale), scale);
const build = (scale = '5.0', rule = 'all') => app.Transcript.build(app.Storage.loadSemesters(), scale, rule);

describe('Transcript.build', () => {
  it('is empty with no semesters', () => {
    const t = build();
    assert.equal(t.semesters.length, 0);
    assert.equal(t.cgpa, 0);
    assert.equal(t.classification, null);
  });

  it('lists semesters oldest first with semester and running cumulative GPA', () => {
    save('Y1', [course(3, 'C')]);               // 3.0
    save('Y2', [course(3, 'A')]);               // 5.0 → cumulative 4.0
    const t = build();
    assert.deepEqual(t.semesters.map(s => s.name), ['Y1', 'Y2']);
    assert.deepEqual(t.semesters.map(s => s.gpa), [3, 5]);
    assert.deepEqual(t.semesters.map(s => s.cumulativeGpa), [3, 4]);
    assert.equal(t.cgpa, 4);
    assert.equal(t.totalUnits, 6);
    assert.equal(t.totalPoints, 24);
    assert.equal(t.classification.label, 'Second Class Upper');
  });

  it('CGPA equals CGPA.calculate and semester rows add up to the totals', () => {
    save('Y1', [course(3, 'A'), course(2, 'C')]);
    save('Y2', [course(4, 'B')]);
    const t = build();
    assert.equal(t.cgpa, Math.round(app.CGPA.calculate('5.0', 'all').cgpa * 100) / 100);
    assert.equal(t.semesters.reduce((n, s) => n + s.units, 0), t.totalUnits);
    assert.equal(Math.round(t.semesters.reduce((n, s) => n + s.points, 0) * 100) / 100, t.totalPoints);
  });

  it('only includes the active scale and counts what it leaves out', () => {
    save('On 5.0', [course(3, 'A')], '5.0');
    save('On 4.0', [course(3, 'B')], '4.0');
    const t = build('5.0');
    assert.equal(t.semesters.length, 1);
    assert.equal(t.omittedOtherScale, 1);
    const t4 = build('4.0');
    assert.equal(t4.semesters[0].name, 'On 4.0');
    assert.equal(t4.cgpa, 3);
  });

  it('applies the "latest" retake rule across semesters', () => {
    save('Y1', [course(3, 'F', 'MAT101'), course(3, 'A', 'PHY101')]);
    save('Y2', [course(3, 'B', 'MAT101')]);                 // resit
    const all = build('5.0', 'all');
    const latest = build('5.0', 'latest');
    assert.equal(all.totalUnits, 9);
    assert.equal(latest.totalUnits, 6);                     // the F attempt is left out
    assert.equal(latest.cgpa, 4.5);                         // (15 + 12) / 6
    assert.equal(latest.repeatsIgnored, 1);
    const failed = latest.semesters[0].courses.find(c => c.code === 'MAT101');
    assert.equal(failed.counted, false);                    // still listed, flagged
    assert.equal(failed.valid, true);
    assert.equal(latest.semesters[0].units, 3);             // semester rows reflect the rule
  });

  it('applies the "best" retake rule', () => {
    save('Y1', [course(3, 'A', 'MAT101')]);
    save('Y2', [course(3, 'C', 'MAT101')]);                 // worse resit
    const best = build('5.0', 'best');
    assert.equal(best.cgpa, 5);
    assert.equal(best.semesters[1].courses[0].counted, false);
  });

  it('flags ungraded courses instead of counting them', () => {
    save('Y1', [course(3, 'A'), { id: 'x', title: 'Pending', code: '', unit: '3', grade: '' }]);
    const c = build().semesters[0].courses.find(x => x.title === 'Pending');
    assert.equal(c.valid, false);
    assert.equal(c.counted, false);
    assert.equal(build().totalUnits, 3);
  });

  it('does not reorder or mutate the stored semesters', () => {
    save('Y1', [course(3, 'C')]); save('Y2', [course(3, 'A')]);
    const before = app.store.get('gpapro_semesters');
    build('5.0', 'latest');
    assert.equal(app.store.get('gpapro_semesters'), before);
  });
});

describe('Export.transcriptCSV', () => {
  it('writes every course, the semester summary and the totals', () => {
    save('Y1', [course(3, 'A', 'MAT101', 'Calculus, I')]);
    save('Y2', [course(2, 'B', 'PHY101', 'Physics')]);
    let out;
    app.Export._downloadFile = (content, name) => { out = { content, name }; };
    app.UI.toast = () => {};
    app.Export.transcriptCSV();
    assert.equal(out.name, 'gpa-transcript.csv');
    assert.ok(out.content.startsWith('\uFEFF'));
    assert.ok(out.content.includes('"Calculus, I"'));       // comma in a title is quoted
    assert.ok(out.content.includes('Y1') && out.content.includes('Y2'));
    assert.match(out.content, /CGPA,4\.60/);                // (3*5 + 2*4) / 5 = 4.6
  });
});
