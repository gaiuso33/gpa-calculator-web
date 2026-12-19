'use strict';
/* Course status: P/F, audit, withdrawn, in progress (GitHub #8). They never enter GPA. */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app;
beforeEach(() => { app = loadApp(); });
const course = (unit, grade, extra = {}) => ({ id: 'c', title: 'Course', code: '', unit: String(unit), grade, ...extra });

describe('statusOf / parseStatus', () => {
  it('statusOf is empty for ordinary and unknown-status courses', () => {
    assert.equal(app.statusOf(course(3, 'A')), '');
    assert.equal(app.statusOf(course(3, 'A', { status: 'bogus' })), '');
    assert.equal(app.statusOf(course(3, '', { status: 'pass' })), 'pass');
  });

  it('parseStatus understands common transcript abbreviations', () => {
    const cases = { P: 'pass', 'p/f': 'pass', Audit: 'audit', AU: 'audit', W: 'withdrawn', IP: 'inprogress', 'In Progress': 'inprogress', A: '', '': '', B: '' };
    for (const [raw, want] of Object.entries(cases)) assert.equal(app.parseStatus(raw), want, raw);
  });
});

describe('Calculator with statuses', () => {
  it('leaves GPA untouched and reports the units separately', () => {
    const r = app.Calculator.calculate([
      course(3, 'A'),
      course(2, '', { status: 'pass' }),
      course(1, '', { status: 'audit' }),
      course(3, '', { status: 'withdrawn' }),
      course(4, '', { status: 'inprogress' }),
    ], '5.0');
    assert.equal(r.gpa, 5);
    assert.equal(r.totalUnits, 3);
    assert.equal(r.validCount, 1);
    assert.deepEqual(r.otherUnits, { pass: 2, audit: 1, withdrawn: 3, inprogress: 4 });
  });

  it('a status wins even if a stale grade is still on the course', () => {
    const r = app.Calculator.calculate([course(3, 'F', { status: 'withdrawn' }), course(3, 'A')], '5.0');
    assert.equal(r.gpa, 5);
    assert.equal(r.totalUnits, 3);
  });

  it('a status-only course set has no GPA', () => {
    const r = app.Calculator.calculate([course(3, '', { status: 'inprogress' })], '5.0');
    assert.equal(r.validCount, 0);
    assert.equal(r.gpa, 0);
  });

  it('an in-progress retake does not replace a real grade under the repeat rules', () => {
    const list = [course(3, 'B', { code: 'MAT101' }), course(3, '', { code: 'MAT101', status: 'inprogress' })];
    assert.equal(app.Calculator.calculate(list, '5.0', 'latest').gpa, 4);
  });

  it('CGPA over saved semesters ignores statuses', () => {
    const cs = [course(3, 'A'), course(2, '', { status: 'pass' })];
    app.Storage.addSemester('S', cs, app.Calculator.calculate(cs, '5.0'), '5.0');
    assert.equal(app.CGPA.calculate('5.0').cgpa, 5);
  });
});

describe('Import with status', () => {
  const run = (csv) => { app.State.scale = '5.0'; return app.Import.parseCSV(csv); };

  it('reads an explicit Status column', () => {
    const { courses, errors } = run('Course Title,Units,Grade,Status\nSeminar,2,,Pass\nMaths,3,A,');
    assert.deepEqual(errors, []);
    assert.equal(courses[0].status, 'pass');
    assert.equal(courses[1].status, undefined);
    assert.equal(courses[1].grade, 'A');
  });

  it('treats a non-letter grade such as W or IP as a status instead of an error', () => {
    const { courses, errors } = run('Course Title,Units,Grade\nChem,3,W\nBio,3,IP\nPhys,3,B');
    assert.deepEqual(errors, []);
    assert.deepEqual(courses.map(c => [c.status || '', c.grade]), [['withdrawn', ''], ['inprogress', ''], ['', 'B']]);
  });

  it('still rejects a genuinely invalid grade', () => {
    const { courses, errors } = run('Course Title,Units,Grade\nChem,3,Z');
    assert.equal(courses.length, 0);
    assert.equal(errors.length, 1);
  });

  it('JSON accepts a status field', () => {
    const { courses } = app.Import.parseJSON(JSON.stringify([{ title: 'Lab', units: 1, status: 'audit' }]));
    assert.equal(courses[0].status, 'audit');
  });
});

describe('Status survives storage, draft and backup', () => {
  it('draft round-trips status and a status-only draft is not blank', () => {
    const cs = [{ id: 'x', title: '', code: '', unit: '', grade: '', status: 'inprogress' }];
    assert.equal(app.Draft.save(cs, '5.0'), true);
    assert.equal(app.Draft.load().courses[0].status, 'inprogress');
  });

  it('backup export then restore keeps each course\'s status', () => {
    const cs = [course(3, 'A'), course(2, '', { status: 'pass' })];
    app.Storage.addSemester('S', cs, app.Calculator.calculate(cs, '5.0'), '5.0');
    const text = app.Storage.exportBackup ? app.Storage.exportBackup() : JSON.stringify({
      app: 'gpapro', version: 1, semesters: app.Storage.loadSemesters(), customScales: [] });
    const fresh = loadApp();
    const parsed = fresh.Storage.parseBackup(text);
    const statuses = parsed.semesters[0].courses.map(c => c.status || '');
    assert.deepEqual(statuses, ['', 'pass']);
    assert.equal(parsed.semesters[0].gpa, 5);
  });
});
