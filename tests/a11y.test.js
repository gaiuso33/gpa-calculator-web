const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./load-app');

describe('A11y helpers (#11)', () => {
  const { A11y } = loadApp();

  test('nextFocus wraps Tab at the last item and Shift+Tab at the first', () => {
    const [a, b, c] = ['a', 'b', 'c'];
    assert.equal(A11y.nextFocus([a, b, c], c, false), a);
    assert.equal(A11y.nextFocus([a, b, c], a, true), c);
    assert.equal(A11y.nextFocus([a, b, c], b, false), null);
    assert.equal(A11y.nextFocus([a, b, c], b, true), null);
  });

  test('nextFocus pulls stray focus back into the dialog and copes with an empty one', () => {
    assert.equal(A11y.nextFocus(['a', 'b'], 'outside', false), 'a');
    assert.equal(A11y.nextFocus(['a', 'b'], 'outside', true), 'b');
    assert.equal(A11y.nextFocus([], 'x', false), null);
  });

  test('markInvalid sets and clears aria-invalid and aria-describedby', () => {
    const attrs = {};
    const input = { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: k => { delete attrs[k]; } };
    const err = {};
    A11y.markInvalid(input, err, true);
    assert.equal(attrs['aria-invalid'], 'true');
    assert.ok(err.id);
    assert.equal(attrs['aria-describedby'], err.id);
    A11y.markInvalid(input, err, false);
    assert.deepEqual(attrs, {});
  });
});
