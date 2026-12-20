'use strict';
/* Draft autosave (Jira #7): the in-progress semester survives a reload. */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app;
beforeEach(() => { app = loadApp(); });

const c = (title, unit, grade, code = '') => ({ id: 'x', title, code, unit, grade });

describe('Draft.save / load', () => {
  it('round-trips courses and scale (ids are not stored)', () => {
    assert.equal(app.Draft.save([c('Calculus', '3', 'A', 'MAT101')], '4.0'), true);
    const d = app.Draft.load();
    assert.equal(d.scale, '4.0');
    assert.deepEqual(d.courses, [{ title: 'Calculus', code: 'MAT101', unit: '3', grade: 'A', status: '', bonus: '' }]);
  });

  it('stores a half-filled row (a title with no grade yet)', () => {
    assert.equal(app.Draft.save([c('Physics', '', '')], '5.0'), true);
    assert.equal(app.Draft.load().courses[0].title, 'Physics');
  });

  it('removes the draft instead of storing an all-blank one', () => {
    app.Draft.save([c('Calculus', '3', 'A')], '5.0');
    assert.equal(app.Draft.save([c('', '', '')], '5.0'), false);
    assert.equal(app.Draft.load(), null);
    assert.equal(app.store.has('gpapro_draft'), false);
  });

  it('returns null for corrupt or malformed data', () => {
    app.store.set('gpapro_draft', '{not json');
    assert.equal(app.Draft.load(), null);
    app.store.set('gpapro_draft', JSON.stringify({ courses: 'nope' }));
    assert.equal(app.Draft.load(), null);
  });

  it('coerces odd field types to strings and skips non-objects', () => {
    app.store.set('gpapro_draft', JSON.stringify({
      scale: '5.0', courses: [null, 7, { title: 'A', unit: 3, grade: null }],
    }));
    assert.deepEqual(app.Draft.load().courses, [{ title: 'A', code: '', unit: '3', grade: '', status: '', bonus: '' }]);
  });

  it('clear() removes the draft', () => {
    app.Draft.save([c('Calculus', '3', 'A')], '5.0');
    app.Draft.clear();
    assert.equal(app.Draft.load(), null);
  });
});

describe('Draft.restore', () => {
  it('fills State with fresh unique ids and the draft scale', () => {
    app.Draft.save([c('A', '3', 'A'), c('B', '2', 'B')], '4.0');
    assert.equal(app.Draft.restore(), true);
    assert.equal(app.State.scale, '4.0');
    assert.equal(app.State.courses.length, 2);
    assert.notEqual(app.State.courses[0].id, app.State.courses[1].id);
    assert.equal(app.State.courses[1].grade, 'B');
  });

  it('returns false and leaves State alone when there is no draft', () => {
    assert.equal(app.Draft.restore(), false);
    assert.equal(app.State.courses.length, 0);
  });

  it('falls back to the current scale and clears grades it lacks when the draft scale is gone', () => {
    app.State.scale = '4.0';
    app.Draft.save([c('A', '3', 'E')], 'custom_deleted');      // E exists on 5.0 only
    app.Draft.restore();
    assert.equal(app.State.scale, '4.0');
    assert.equal(app.State.courses[0].grade, '');
  });
});

describe('Draft timing guards', () => {
  it('schedule() and flush() do nothing until armed (blank starter row must not wipe a draft)', () => {
    app.Draft.save([c('A', '3', 'A')], '5.0');
    app.State.courses = [{ id: 'c1', title: '', code: '', unit: '', grade: '' }];
    app.Draft.flush();
    assert.notEqual(app.Draft.load(), null);
    app.Draft.arm();
    app.Draft.flush();
    assert.equal(app.Draft.load(), null);
  });

  it('flush() writes the current State once armed', () => {
    app.Draft.arm();
    app.State.courses = [c('Chem', '2', 'C')];
    app.Draft.flush();
    assert.equal(app.Draft.load().courses[0].title, 'Chem');
  });
});

describe('Draft + editing a saved semester', () => {
  const saved = () => app.Storage.addSemester('Sem 1', [c('A', '3', 'A')],
    app.Calculator.calculate([c('A', '3', 'A')], '5.0'), '5.0');

  it('round-trips the editing id', () => {
    const sem = saved();
    app.Draft.save([c('A', '3', 'B')], '5.0', sem.id);
    assert.equal(app.Draft.load().editingId, sem.id);
  });

  it('restore() re-links to the saved semester', () => {
    const sem = saved();
    app.Draft.save([c('A', '3', 'B')], '5.0', sem.id);
    app.Draft.restore();
    assert.equal(app.State.editingId, sem.id);
  });

  it('restore() drops the link when the semester was deleted meanwhile', () => {
    const sem = saved();
    app.Draft.save([c('A', '3', 'B')], '5.0', sem.id);
    app.Storage.deleteSemester(sem.id);
    app.Draft.restore();
    assert.equal(app.State.editingId, null);
  });

  it('restore() keeps the link when the scale was switched while editing (Update can change a semester\'s scale)', () => {
    const sem = saved();                                   // saved on 5.0
    app.Draft.save([c('A', '3', 'B')], '4.0', sem.id);
    app.Draft.restore();
    assert.equal(app.State.scale, '4.0');
    assert.equal(app.State.editingId, sem.id);
  });

  it('a draft with no editing id restores as a plain draft', () => {
    app.Draft.save([c('A', '3', 'B')], '5.0');
    app.Draft.restore();
    assert.equal(app.State.editingId, null);
  });
});
