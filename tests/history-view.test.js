'use strict';
/* History search / sort / filter (GitHub #14). A pure view: storage is never reordered. */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app, V;
const sem = (name, gpa, scale, savedAt) => ({ id: `id_${name}`, name, gpa, scale, savedAt, courses: [] });
const data = () => [
  sem('200L Second', 4.0, '5.0', '2026-03-01T10:00:00Z'),
  sem('100L First', 3.0, '5.0', '2025-01-01T10:00:00Z'),
  sem('Exchange term', 3.5, '4.0', '2026-01-01T10:00:00Z'),
  sem('100L Second', 4.5, '5.0', '2025-06-01T10:00:00Z'),
];
const names = list => list.map(s => s.name);

beforeEach(() => { app = loadApp(); V = app.HistoryView; V.reset(); });

describe('HistoryView.apply', () => {
  it('defaults to newest first', () => {
    assert.deepEqual(names(V.apply(data())), ['200L Second', 'Exchange term', '100L Second', '100L First']);
  });

  it('sorts oldest first', () => {
    V.sort = 'oldest';
    assert.deepEqual(names(V.apply(data())), ['100L First', '100L Second', 'Exchange term', '200L Second']);
  });

  it('sorts by name with numbers in natural order, both directions', () => {
    const list = [sem('Sem 10', 3, '5.0', '2026-01-01'), sem('Sem 2', 3, '5.0', '2026-01-02'), sem('sem 1', 3, '5.0', '2026-01-03')];
    V.sort = 'name-az';
    assert.deepEqual(names(V.apply(list)), ['sem 1', 'Sem 2', 'Sem 10']);
    V.sort = 'name-za';
    assert.deepEqual(names(V.apply(list)), ['Sem 10', 'Sem 2', 'sem 1']);
  });

  it('sorts by GPA as a share of each scale (3.5/4.0 beats 4.0/5.0)', () => {
    V.sort = 'gpa-high';
    // shares: 100L Second 0.90, Exchange 0.875, 200L Second 0.80, 100L First 0.60
    assert.deepEqual(names(V.apply(data())), ['100L Second', 'Exchange term', '200L Second', '100L First']);
    V.sort = 'gpa-low';
    assert.deepEqual(names(V.apply(data())), ['100L First', '200L Second', 'Exchange term', '100L Second']);
  });

  it('filters by scale', () => {
    V.scale = '4.0';
    assert.deepEqual(names(V.apply(data())), ['Exchange term']);
    V.scale = '5.0';
    assert.equal(V.apply(data()).length, 3);
  });

  it('searches names case-insensitively and combines with the scale filter', () => {
    V.query = '  100l ';
    assert.deepEqual(names(V.apply(data())), ['100L Second', '100L First']);
    V.scale = '4.0';
    assert.deepEqual(V.apply(data()), []);
  });

  it('breaks ties newest first', () => {
    const list = [sem('A', 4, '5.0', '2025-01-01'), sem('B', 4, '5.0', '2026-01-01')];
    V.sort = 'gpa-high';
    assert.deepEqual(names(V.apply(list)), ['B', 'A']);
  });

  it('does not mutate its input (storage order is untouched)', () => {
    const list = data();
    const before = names(list);
    V.sort = 'name-az'; V.query = 'l';
    V.apply(list);
    assert.deepEqual(names(list), before);
  });

  it('an unknown sort key falls back to newest first', () => {
    V.sort = 'bogus';
    assert.deepEqual(names(V.apply(data()))[0], '200L Second');
  });

  it('isDefault() and reset()', () => {
    assert.equal(V.isDefault(), true);
    V.query = 'x'; assert.equal(V.isDefault(), false);
    V.reset(); assert.equal(V.isDefault(), true);
  });
});

describe('HistoryView and storage', () => {
  it('filtering/sorting never changes what is stored or backed up', () => {
    const save = (n, scale) => app.Storage.addSemester(n, [{ id: 'c', title: 't', code: '', unit: '3', grade: scale === '5.0' ? 'A' : 'B' }],
      app.Calculator.calculate([{ unit: '3', grade: scale === '5.0' ? 'A' : 'B' }], scale), scale);
    save('One', '5.0'); save('Two', '4.0');
    const before = app.store.get('gpapro_semesters');
    V.sort = 'name-az'; V.scale = '4.0'; V.query = 'two';
    V.apply(app.Storage.loadSemesters());
    assert.equal(app.store.get('gpapro_semesters'), before);
  });
});
