const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./load-app');

describe('honours bonus (#9)', () => {
  test('bonusOf clamps and ignores junk', () => {
    const { Calculator, MAX_BONUS } = loadApp();
    assert.equal(Calculator.bonusOf({ bonus: '1' }), 1);
    assert.equal(Calculator.bonusOf({ bonus: '0.5' }), 0.5);
    assert.equal(Calculator.bonusOf({ bonus: '' }), 0);
    assert.equal(Calculator.bonusOf({ bonus: 'abc' }), 0);
    assert.equal(Calculator.bonusOf({ bonus: '-1' }), 0);
    assert.equal(Calculator.bonusOf({ bonus: '99' }), MAX_BONUS);
    assert.equal(Calculator.bonusOf({}), 0);
  });

  test('effectiveGP adds the bonus to a graded course only', () => {
    const { Calculator } = loadApp();
    assert.equal(Calculator.effectiveGP({ grade: 'A', bonus: '1' }, '5.0'), 6);
    assert.equal(Calculator.effectiveGP({ grade: 'A' }, '5.0'), 5);
    assert.equal(Calculator.effectiveGP({ grade: '', bonus: '1' }, '5.0'), null);
  });

  test('calculate uses the bonus, and status courses ignore it', () => {
    const { Calculator } = loadApp();
    const r = Calculator.calculate([
      { unit: '3', grade: 'A', bonus: '1' },
      { unit: '3', grade: 'C' },
      { unit: '3', grade: '', status: 'pass', bonus: '2' },
    ], '5.0');
    assert.equal(r.totalPoints, 3 * 6 + 3 * 3);
    assert.equal(r.totalUnits, 6);
    assert.equal(r.gpa, +(27 / 6).toFixed(2));
  });

  test('import reads a bonus column and rejects out-of-range values', () => {
    const app = loadApp();
    const ok = app.Import.parseCSV('Course Title,Units,Grade,Bonus\nCalc,3,A,1\nPhys,3,B,');
    assert.equal(ok.errors.length, 0);
    assert.equal(ok.courses[0].bonus, '1');
    assert.equal(ok.courses[1].bonus, undefined);
    const bad = app.Import.parseCSV('Course Title,Units,Grade,Bonus\nCalc,3,A,9');
    assert.equal(bad.courses.length, 0);
    assert.match(bad.errors[0], /bonus/);
    const js = app.Import.parseJSON(JSON.stringify([{ title: 'X', units: 2, grade: 'A', bonus: 0.5 }]));
    assert.equal(js.courses[0].bonus, '0.5');
  });

  test('draft keeps the bonus', () => {
    const app = loadApp();
    app.Draft.save([{ title: 'A', code: '', unit: '3', grade: 'A', bonus: '1' }], '5.0');
    assert.equal(app.Draft.load().courses[0].bonus, '1');
  });
});
