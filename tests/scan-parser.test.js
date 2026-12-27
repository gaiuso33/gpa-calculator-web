const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./load-app');

const rows = (text, scale = '5.0', existing = []) => loadApp().ScanParser.parse(text, scale, existing).map(r => ({
  title: r.title, code: r.code, unit: r.unit, grade: r.grade, include: r.include, issues: r.issues.slice(),
}));
const j = x => JSON.stringify(x);

describe('ScanParser (#16)', () => {
  test('reads code, title, units and grade from a table row', () => {
    assert.equal(j(rows('MTH101 Elementary Mathematics I 3 A')),
      j([{ title: 'Elementary Mathematics I', code: 'MTH 101', unit: '3', grade: 'A', include: true, issues: [] }]));
  });

  test('copes with extra columns (score, grade points) and pipes', () => {
    const r = rows('| STA 211 | Probability I | 3 | 68 | B | 4 | 12 |');
    assert.equal(r.length, 1);
    assert.equal(r[0].code, 'STA 211');
    assert.equal(r[0].title, 'Probability I');
    assert.equal(r[0].unit, '3');
    assert.equal(r[0].grade, 'B');
  });

  test('repairs letters misread as digits inside the code', () => {
    const r = rows('MTHl0O Calculus 4 C');
    assert.equal(r[0].code, 'MTH 100');
  });

  test('flags rows with no usable grade or units and leaves them unticked', () => {
    const r = rows('CSC 201 Data Structures 3 X\nPHY 101 General Physics');
    assert.equal(r[0].include, false);
    assert.match(r[0].issues.join(' '), /Grade not found/);
    assert.equal(r[1].include, false);
    assert.match(r[1].issues.join(' '), /Units not found/);
  });

  test('uses the active scale to decide which grades are valid', () => {
    assert.equal(rows('ECO 101 Economics 3 E', '5.0')[0].include, true);
    assert.equal(rows('ECO 101 Economics 3 E', '4.0')[0].include, false);      // no E on the 4.0 scale
    assert.equal(rows('ECO 101 Economics 3 B+', '4.0pm')[0].include, true);
    const bad = rows('ECO 101 Economics 3 B+', '5.0')[0];
    assert.equal(bad.include, false);
    assert.match(bad.issues.join(' '), /not on this scale/);
  });

  test('ignores header, total and noise lines', () => {
    const text = 'UNIVERSITY OF IBADAN\nFirst Semester 2023/2024\nCode Title Unit Grade\nMTH 101 Algebra 2 B\nTotal Units 18 GPA 4.2';
    const r = rows(text);
    assert.equal(r.length, 1);
    assert.equal(r[0].title, 'Algebra');
  });

  test('falls back to title-units-grade lines when the sheet has no codes', () => {
    const r = rows('Introduction to Statistics 3 B\nBasic Computing 2 A');
    assert.equal(r.length, 2);
    assert.equal(r[0].code, '');
    assert.equal(r[1].grade, 'A');
  });

  test('unticks a course already on the page and a repeat within the scan', () => {
    const r = rows('MTH 101 Algebra 2 B\nMTH101 Algebra 2 B\nSTA 111 Stats 3 A', '5.0', [{ code: 'STA 111' }]);
    assert.equal(j(r.map(x => x.include)), j([true, false, false]));
    assert.match(r[1].issues.join(' '), /Already listed/);
  });

  test('accepts lower-case codes and reads doubled grades, but leaves doubtful grades unticked', () => {
    const r = rows('csc 101 Introduction to Computing 2 66 A\nPHY 101 General Physics | 3 69 Cc\nGST 111 English 2 66 b');
    assert.equal(r[0].code, 'CSC 101');
    assert.equal(r[0].include, true);
    assert.equal(r[1].grade, 'C');
    assert.equal(r[1].include, false);
    assert.match(r[1].issues.join(' '), /Check the grade/);
    assert.equal(r[2].grade, 'B');
    assert.equal(r[2].include, false);
  });

  test('a course code must be the first column, not a number inside a sentence', () => {
    const r = rows('MTH 101 Algebra 2 B\nResults for the 2023 year 101 Students 3 A');
    assert.equal(r.length, 1);
    assert.equal(r[0].code, 'MTH 101');
  });

  test('returns nothing for empty or unreadable text', () => {
    assert.equal(rows('').length, 0);
    assert.equal(rows('~~ ## ,,').length, 0);
  });
});
