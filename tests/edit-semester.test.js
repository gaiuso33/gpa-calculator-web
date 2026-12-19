'use strict';
/* Storage.updateSemester (GitHub #6): saving an edited semester updates it instead of duplicating. */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app;
beforeEach(() => { app = loadApp(); });

const course = (unit, grade, title = 'Course') => ({ id: 'c', title, code: '', unit: String(unit), grade });
const save = (name, courses, scale = '5.0') =>
  app.Storage.addSemester(name, courses, app.Calculator.calculate(courses, scale), scale);

describe('Storage.updateSemester', () => {
  it('overwrites in place: same id, position and saved date, no duplicate', () => {
    const first = save('First', [course(3, 'C')]);
    const second = save('Second', [course(3, 'A')]);          // newest-first: [Second, First]
    const edited = [course(3, 'A')];
    const r = app.Calculator.calculate(edited, '5.0');
    const out = app.Storage.updateSemester(first.id, 'First (fixed)', edited, r, '5.0');

    const sems = app.Storage.loadSemesters();
    assert.equal(sems.length, 2);
    assert.deepEqual(sems.map(s => s.id), [second.id, first.id]);
    assert.equal(out.id, first.id);
    assert.equal(sems[1].name, 'First (fixed)');
    assert.equal(sems[1].gpa, 5);
    assert.equal(sems[1].savedAt, first.savedAt);
  });

  it('trims the name and copies courses (later mutation does not leak into storage)', () => {
    const s = save('S', [course(3, 'C')]);
    const edited = [course(2, 'B', 'Chem')];
    app.Storage.updateSemester(s.id, '  Renamed  ', edited, app.Calculator.calculate(edited, '5.0'), '5.0');
    edited[0].title = 'mutated';
    const got = app.Storage.loadSemesters()[0];
    assert.equal(got.name, 'Renamed');
    assert.equal(got.courses[0].title, 'Chem');
  });

  it('can move a semester to a different scale and refreshes its totals', () => {
    const s = save('S', [course(3, 'A')], '5.0');
    const edited = [course(3, 'A')];
    app.Storage.updateSemester(s.id, 'S', edited, app.Calculator.calculate(edited, '4.0'), '4.0');
    const got = app.Storage.loadSemesters()[0];
    assert.equal(got.scale, '4.0');
    assert.equal(got.gpa, 4);
    assert.equal(got.totalPoints, 12);
  });

  it('returns null and changes nothing when the semester no longer exists', () => {
    save('Keep', [course(3, 'A')]);
    const before = app.store.get('gpapro_semesters');
    const edited = [course(3, 'F')];
    assert.equal(app.Storage.updateSemester('sem_missing', 'X', edited, app.Calculator.calculate(edited, '5.0'), '5.0'), null);
    assert.equal(app.store.get('gpapro_semesters'), before);
  });

  it('CGPA reflects the edit', () => {
    const s = save('S1', [course(3, 'C')]);                    // 3.0
    save('S2', [course(3, 'A')]);                              // 5.0 → CGPA 4.0
    assert.equal(app.CGPA.calculate().cgpa, 4);
    const edited = [course(3, 'A')];
    app.Storage.updateSemester(s.id, 'S1', edited, app.Calculator.calculate(edited, '5.0'), '5.0');
    assert.equal(app.CGPA.calculate().cgpa, 5);
  });
});
