'use strict';
/* Regression: the "View" button on a saved semester threw "scaleLabel is not defined". */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./load-app');

describe('UI.openViewModal', () => {
  it('renders the semester summary with the scale label', () => {
    const body = { style: {} };
    const app = loadApp({ document: { body } });
    const cs = [{ id: 'c', title: 'Maths', code: 'MAT101', unit: '3', grade: 'A' }];
    const sem = app.Storage.addSemester('Sem 1', cs, app.Calculator.calculate(cs, '5.0'), '5.0');

    const toasts = [];
    app.UI.toast = (m, k) => toasts.push([k, m]);
    app.UI.els = { viewModalTitle: {}, viewModalBody: {}, viewModal: { hidden: true } };
    app.UI.openViewModal(sem.id);

    assert.deepEqual(toasts, []);                                   // no "Failed to open semester details"
    assert.equal(app.UI.els.viewModal.hidden, false);
    assert.equal(app.UI.els.viewModalTitle.textContent, 'Sem 1');
    assert.match(app.UI.els.viewModalBody.innerHTML, /5\.00 \/ 5\.0/);
    assert.match(app.UI.els.viewModalBody.innerHTML, /Maths/);
  });
});
