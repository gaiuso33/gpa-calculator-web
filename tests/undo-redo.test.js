'use strict';
/* Undo / redo (GitHub #7). UI rendering is stubbed: only the state stacks are under test. */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

let app, um, S;
const titles = () => S.courses.map(c => c.title);
/** Mimic an edit the way the app does: snapshot first, then change State. */
const edit = (...t) => { um.saveState(); S.courses = t.map((title, i) => ({ id: `c${i}`, title, code: '', unit: '', grade: '' })); };

beforeEach(() => {
  app = loadApp();
  um = app.UndoManager; S = app.State;
  app.UI.renderCourseList = () => {};
  app.UI.updateDashboard = () => {};
  app.UI.toast = () => {};
  um.stack = []; um.redoStack = [];
  S.courses = [];
});

describe('UndoManager undo/redo', () => {
  it('undo then redo returns to the edited state', () => {
    edit('A');
    edit('A', 'B');
    assert.deepEqual(titles(), ['A', 'B']);
    um.undo();
    assert.deepEqual(titles(), ['A']);
    um.redo();
    assert.deepEqual(titles(), ['A', 'B']);
  });

  it('supports several undos then the same number of redos', () => {
    edit('A'); edit('A', 'B'); edit('A', 'B', 'C');
    um.undo(); um.undo(); um.undo();
    assert.deepEqual(titles(), []);
    um.redo(); um.redo(); um.redo();
    assert.deepEqual(titles(), ['A', 'B', 'C']);
  });

  it('a new edit clears the redo stack', () => {
    edit('A'); edit('A', 'B');
    um.undo();
    assert.equal(um.redoStack.length, 1);
    edit('X');
    assert.equal(um.redoStack.length, 0);
    assert.equal(um.redo(), false);
    assert.deepEqual(titles(), ['X']);
  });

  it('redo with nothing to redo is a no-op', () => {
    edit('A');
    assert.equal(um.redo(), false);
    assert.deepEqual(titles(), ['A']);
  });

  it('undo with nothing to undo is a no-op', () => {
    S.courses = [{ id: 'k', title: 'Keep', code: '', unit: '', grade: '' }];
    assert.equal(um.undo(), false);
    assert.deepEqual(titles(), ['Keep']);
  });

  it('restores the scale along with the courses', () => {
    S.scale = '5.0';
    edit('A');
    S.scale = '4.0';
    um.undo();
    assert.equal(S.scale, '5.0');
    um.redo();
    assert.equal(S.scale, '4.0');
  });

  it('snapshots are copies: later mutation does not corrupt history', () => {
    edit('A');
    S.courses[0].title = 'mutated';
    um.undo();
    um.redo();
    assert.deepEqual(titles(), ['mutated']);     // redo captured the state at undo time
    um.undo();
    assert.deepEqual(titles(), []);
  });

  it('caps both stacks at maxSize', () => {
    for (let i = 0; i < um.maxSize + 5; i++) edit(`c${i}`);
    assert.equal(um.stack.length, um.maxSize);
    for (let i = 0; i < um.maxSize + 5; i++) um.undo();
    assert.equal(um.redoStack.length, um.maxSize);
  });
});
