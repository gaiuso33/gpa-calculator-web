/**
 * GPA Calculator Pro — app.js (ENHANCED)
 * ============================================================
 * Architecture: Module-object pattern with improvements:
 * - Global error handling with try-catch blocks
 * - Keyboard shortcuts (Ctrl+N, Ctrl+S, Ctrl+E, Ctrl+Z, Ctrl+Shift+Z, Escape)
 * - SVG ring animations for smooth GPA updates
 * - Enhanced input validation with edge cases
 * - CSV & JSON import functionality
 * - Cumulative GPA tracking (CGPA)
 * - Undo/Redo system for course operations
 * - Improved error handling for all exports
 *
 * Folder: js/app.js
 * Dependencies: jsPDF + jsPDF-autotable (CDN, see index.html)
 * ============================================================
 */

'use strict';

/* ============================================================
   1. CONSTANTS
   ============================================================ */

const GRADE_SCALES = {
  '5.0': {
    label: '5.0',
    max: 5.0,
    grades: {
      A: 5,
      B: 4,
      C: 3,
      D: 2,
      E: 1,
      F: 0,
    },
    options: [
      { value: 'A', label: 'A — 5' },
      { value: 'B', label: 'B — 4' },
      { value: 'C', label: 'C — 3' },
      { value: 'D', label: 'D — 2' },
      { value: 'E', label: 'E — 1' },
      { value: 'F', label: 'F — 0' },
    ],
  },
  '4.0': {
    label: '4.0',
    max: 4.0,
    grades: {
      A: 4,
      B: 3,
      C: 2,
      D: 1,
      F: 0,
    },
    options: [
      { value: 'A', label: 'A — 4' },
      { value: 'B', label: 'B — 3' },
      { value: 'C', label: 'C — 2' },
      { value: 'D', label: 'D — 1' },
      { value: 'F', label: 'F — 0' },
    ],
  },
};

const CLASSIFICATIONS = {
  '5.0': [
    { min: 4.50, max: 5.00, label: 'First Class', cssClass: 'first-class', desc: 'Outstanding academic performance' },
    { min: 3.50, max: 4.49, label: 'Second Class Upper', cssClass: 'second-upper', desc: 'Excellent academic performance' },
    { min: 2.40, max: 3.49, label: 'Second Class Lower', cssClass: 'second-lower', desc: 'Good academic performance' },
    { min: 1.50, max: 2.39, label: 'Third Class', cssClass: 'third-class', desc: 'Satisfactory academic performance' },
    { min: 1.00, max: 1.49, label: 'Pass', cssClass: 'pass', desc: 'Minimum passing threshold' },
    { min: 0.00, max: 0.99, label: 'Fail', cssClass: 'fail', desc: 'Below minimum passing threshold' },
  ],
  '4.0': [
    { min: 3.60, max: 4.00, label: 'First Class', cssClass: 'first-class', desc: 'Outstanding academic performance' },
    { min: 3.00, max: 3.59, label: 'Second Class Upper', cssClass: 'second-upper', desc: 'Excellent academic performance' },
    { min: 2.00, max: 2.99, label: 'Second Class Lower', cssClass: 'second-lower', desc: 'Good academic performance' },
    { min: 1.00, max: 1.99, label: 'Third Class', cssClass: 'third-class', desc: 'Satisfactory academic performance' },
    { min: 0.50, max: 0.99, label: 'Pass', cssClass: 'pass', desc: 'Minimum passing threshold' },
    { min: 0.00, max: 0.49, label: 'Fail', cssClass: 'fail', desc: 'Below minimum passing threshold' },
  ],
};

const STORAGE_KEY = 'gpapro_semesters';
const THEME_KEY = 'gpapro_theme';
const SCALE_KEY = 'gpapro_scale';
const DRAFT_KEY = 'gpapro_draft';

/* Course status (#8). A course is 'graded' unless it has one of these; they never enter GPA.
   In the UI they are choices in the Grade dropdown, stored as course.status (grade stays empty). */
const STATUSES = {
  pass:       { label: 'Pass (P/F)',        short: 'P',  aliases: ['p', 'pass', 'p/f', 'pf', 'passed', 's', 'satisfactory'] },
  audit:      { label: 'Audit / non-credit', short: 'AU', aliases: ['au', 'aud', 'audit', 'nc', 'non-credit', 'noncredit'] },
  withdrawn:  { label: 'Withdrawn',         short: 'W',  aliases: ['w', 'wd', 'withdrawn', 'withdraw'] },
  inprogress: { label: 'In progress',       short: 'IP', aliases: ['ip', 'in progress', 'in-progress', 'inprogress', 'ongoing', 'current'] },
};
/** The status key of a course, or '' for an ordinary graded course. */
const statusOf = c => (c && Object.hasOwn(STATUSES, c.status) ? c.status : '');
/** Map free text ('P', 'in progress', ...) to a status key, or ''. */
const parseStatus = raw => {
  const t = String(raw ?? '').trim().toLowerCase();
  return Object.keys(STATUSES).find(k => k === t || STATUSES[k].aliases.includes(t)) || '';
};
const WEIGHTED_KEY = 'gpapro_weighted';
const MAX_BONUS = 2;          // most extra grade points one course can carry (honours / weighted courses, #9)
const RING_CIRCUMFERENCE = 2 * Math.PI * 52;


/* ============================================================
   2. APPLICATION STATE
   ============================================================ */

const State = {
  courses: [],
  scale: '5.0',
  repeatRule: 'all',
  weighted: false,            // show the per-course bonus field (#9)
  editingId: null,            // id of the saved semester loaded for editing (#6)
  theme: 'dark',
  _idCounter: 0,

  nextId() {
    return `course_${++this._idCounter}`;
  },
};


/* ============================================================
   3. CALCULATOR MODULE
   ============================================================ */

const Calculator = {
  gradePoint(grade, scale) {
    if (!grade) return null;
    const points = GRADE_SCALES[scale]?.grades;
    return points?.[grade] ?? null;
  },

  /** Honours bonus on a course: 0 to MAX_BONUS extra grade points; blank or invalid counts as 0. */
  bonusOf(c) {
    const b = parseFloat(c && c.bonus);
    return isFinite(b) ? Math.min(Math.max(b, 0), MAX_BONUS) : 0;
  },

  /** Grade points per unit including the bonus, or null when the course has no valid grade. */
  effectiveGP(c, scale) {
    const gp = this.gradePoint(c.grade, scale);
    return gp === null ? null : gp + this.bonusOf(c);
  },

  coursePoints(unit, grade, scale) {
    const gp = this.gradePoint(grade, scale);
    if (gp === null || isNaN(unit) || unit <= 0) return null;
    return unit * gp;
  },

  _isValid(c, scale) {
    const u = parseFloat(c.unit);
    return !statusOf(c) && !!c.grade && !isNaN(u) && u > 0 && this.gradePoint(c.grade, scale) !== null;
  },

  /** rule: 'all' (default) | 'latest' | 'best'. Retakes are matched by course code, case-insensitively. */
  resolveRepeats(courses, scale, rule = 'all') {
    if (rule !== 'latest' && rule !== 'best') return courses;
    const key = c => String(c.code ?? '').trim().toLowerCase();
    const winner = new Map();                                    // code → index of the attempt that counts
    courses.forEach((c, i) => {
      const k = key(c);
      if (!k || !this._isValid(c, scale)) return;                // blank/invalid retakes never replace a real grade
      const cur = winner.get(k);
      if (cur === undefined || rule === 'latest' ||
        this.effectiveGP(c, scale) >= this.effectiveGP(courses[cur], scale)) winner.set(k, i);
    });
    const keep = new Set(winner.values());
    return courses.filter((c, i) => !key(c) || !this._isValid(c, scale) || keep.has(i));
  },

  /** How many valid attempts the rule leaves out (for the "n repeats not counted" note). */
  repeatsIgnored(courses, scale, rule = 'all') {
    const count = list => list.filter(c => this._isValid(c, scale)).length;
    return count(courses) - count(this.resolveRepeats(courses, scale, rule));
  },

  /** Units/points of the semesters on `scale`, pooled oldest-first (storage is newest-first),
      with the repeat rule applied ACROSS semesters so a resit replaces the earlier attempt. */
  pool(semesters, scale, rule = 'all') {
    const flat = [...semesters].reverse().filter(s => s.scale === scale).flatMap(s => s.courses || []);
    const r = this.calculate(flat, scale, rule);
    return { units: r.totalUnits, points: r.totalPoints };
  },

  calculate(courses, scale, rule = 'all') {
    courses = this.resolveRepeats(courses, scale, rule);         // ← the only new line; rest is unchanged
    let totalPoints = 0;
    let totalUnits = 0;
    let validCount = 0;
    const otherUnits = { pass: 0, audit: 0, withdrawn: 0, inprogress: 0 };   // units kept out of GPA, by status (#8)

    for (const course of courses) {
      const unit = parseFloat(course.unit);
      const st = statusOf(course);
      if (st) { if (unit > 0) otherUnits[st] += unit; continue; }
      const gp = this.effectiveGP(course, scale);
      if (!course.grade || isNaN(unit) || unit <= 0 || gp === null) continue;
      totalPoints += unit * gp;
      totalUnits += unit;
      validCount += 1;
    }

    const gpa = totalUnits > 0 ? totalPoints / totalUnits : 0;
    return {
      gpa: Math.round(gpa * 100) / 100,
      totalUnits,
      totalPoints: Math.round(totalPoints * 100) / 100,
      validCount,
      otherUnits,
    };
  },


  classify(gpa, scale) {
    if (gpa <= 0 && State.courses.filter(c => c.grade && parseFloat(c.unit) > 0).length === 0) {
      return null;
    }
    const rules = CLASSIFICATIONS[scale] ?? [];
    return rules.find(r => gpa >= r.min) ?? rules[rules.length - 1];
  },
};


/* ============================================================
   4. STORAGE MODULE
   ============================================================ */

const Storage = {
  loadSemesters() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.error('Failed to load semesters:', err);
      return [];
    }
  },
  saveRepeatRule(rule) {
    try { localStorage.setItem('gpapro_repeat_rule', rule); } catch (err) { console.warn('Could not save repeat rule', err); }
  },

  loadRepeatRule() {
    try {
      const v = localStorage.getItem('gpapro_repeat_rule');
      return (v === 'latest' || v === 'best') ? v : 'all';
    } catch { return 'all'; }
  },
  /* ── Backup / restore (#15, extended for custom scales in #19) ──
   Replace buildBackup, parseBackup, mergeSemesters and restoreBackup in your Storage object with these. */

  buildBackup() {
    return JSON.stringify({
      app: 'gpapro', version: 1,
      exportedAt: new Date().toISOString(),
      semesters: this.loadSemesters(),
      customScales: Scales.listCustom(),          // so restored semesters keep their grading scale
    }, null, 2);
  },

  /** Validates a backup and returns what WOULD be restored. Has no side effects (safe for previews). */
  parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('File is not valid JSON'); }
    if (!data || data.app !== 'gpapro' || !Array.isArray(data.semesters)) throw new Error('Not a GPA Pro backup file');
    if (data.version > 1) throw new Error('Backup was made by a newer version of GPA Pro');

    // Scales defined inside the file, validated but NOT registered yet
    const fileScales = (Array.isArray(data.customScales) ? data.customScales : [])
      .map(d => Scales.validate(d, { requireId: true })).filter(v => v.ok).map(v => v.clean);
    const tableOf = id => GRADE_SCALES[id] || fileScales.find(d => d.id === id);

    // Totals computed against the scale's own table, so a scale we have not registered yet still works
    const totals = (courses, table) => {
      let units = 0, points = 0, valid = 0;
      for (const c of courses) {
        const u = parseFloat(c.unit);
        if (!c.grade || isNaN(u) || u <= 0 || !Object.hasOwn(table.grades, c.grade)) continue;
        units += u; points += u * (table.grades[c.grade] + Calculator.bonusOf(c)); valid++;
      }
      const r2 = x => Math.round((x + 1e-9) * 100) / 100;
      return { gpa: units > 0 ? r2(points / units) : 0, totalUnits: units, totalPoints: r2(points), validCount: valid };
    };

    const semesters = []; let skipped = 0;
    data.semesters.forEach((s, i) => {
      const name = typeof s?.name === 'string' ? s.name.trim().slice(0, 60) : '';
      const table = tableOf(s?.scale);
      if (!name || !table || !Array.isArray(s.courses)) { skipped++; return; }

      const courses = s.courses.map(c => {
        const g = String(c?.grade ?? '').toUpperCase();
        const n = parseFloat(c?.unit);
        return {
          id: `course_${i}_${Math.random().toString(36).slice(2, 8)}`,
          title: String(c?.title ?? '').slice(0, 100),
          code: String(c?.code ?? '').slice(0, 20),
          unit: (isFinite(n) && n > 0 && n <= 50) ? String(n) : '',
          grade: (!statusOf(c) && Object.hasOwn(table.grades, g)) ? g : '',
          ...(statusOf(c) ? { status: c.status } : {}),
          ...(Calculator.bonusOf(c) > 0 ? { bonus: String(Calculator.bonusOf(c)) } : {}),
        };
      });

      const r = totals(courses, table);             // recompute; never trust totals in the file
      if (r.validCount === 0) { skipped++; return; }
      const d = new Date(s.savedAt);
      semesters.push({
        id: (typeof s.id === 'string' && /^[\w-]+$/.test(s.id)) ? s.id : `sem_${Date.now()}_${i}`,
        name, scale: s.scale, gpa: r.gpa, totalUnits: r.totalUnits, totalPoints: r.totalPoints, courses,
        savedAt: isNaN(d) ? new Date().toISOString() : d.toISOString(),
      });
    });

    const usedScales = new Set(semesters.map(s => s.scale));
    return { semesters, skipped, customScales: fileScales.filter(d => usedScales.has(d.id)) };
  },

  mergeSemesters(existing, incoming) {
    const ids = new Set(existing.map(s => s.id));
    const fresh = incoming.filter(s => !ids.has(s.id));
    const all = [...existing, ...fresh].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
    return { semesters: all, added: fresh.length, duplicates: incoming.length - fresh.length };
  },

  restoreBackup(text, mode) {
    const { semesters, skipped, customScales } = this.parseBackup(text);
    Scales.importDefs(customScales);                // register the scales these semesters need
    if (mode === 'replace') { this.saveSemesters(semesters); return { added: semesters.length, duplicates: 0, skipped }; }
    const m = this.mergeSemesters(this.loadSemesters(), semesters);
    this.saveSemesters(m.semesters);
    return { added: m.added, duplicates: m.duplicates, skipped };
  },


  saveSemesters(semesters) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(semesters));
    } catch (err) {
      console.error('GPA Pro: localStorage write failed', err);
      UI.toast('Could not save to local storage', 'error');
    }
  },

  addSemester(name, courses, result, scale) {
    const semesters = this.loadSemesters();
    const entry = {
      id: `sem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,   // random suffix: two saves in one millisecond must not share an id (updateSemester finds by id)
      name: name.trim(),
      scale,
      gpa: result.gpa,
      totalUnits: result.totalUnits,
      totalPoints: result.totalPoints,
      courses: courses.map(c => ({ ...c })),
      savedAt: new Date().toISOString(),
    };
    semesters.unshift(entry);
    this.saveSemesters(semesters);
    return entry;
  },

  /** Overwrite a saved semester in place (keeps its id, position and saved date). Returns it, or null if it no longer exists. */
  updateSemester(id, name, courses, result, scale) {
    const semesters = this.loadSemesters();
    const target = semesters.find(s => s.id === id);
    if (!target) return null;
    Object.assign(target, {
      name: name.trim(),
      scale,
      gpa: result.gpa,
      totalUnits: result.totalUnits,
      totalPoints: result.totalPoints,
      courses: courses.map(c => ({ ...c })),
    });
    this.saveSemesters(semesters);
    return target;
  },

  deleteSemester(id) {
    const semesters = this.loadSemesters().filter(s => s.id !== id);
    this.saveSemesters(semesters);
  },

  renameSemester(id, newName) {
    const semesters = this.loadSemesters();
    const target = semesters.find(s => s.id === id);
    if (target) {
      target.name = newName.trim();
      this.saveSemesters(semesters);
    }
  },

  saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      console.warn('Could not save theme preference', err);
    }
  },

  loadTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || 'dark';
    } catch {
      return 'dark';
    }
  },

  saveScale(scale) {
    try {
      localStorage.setItem(SCALE_KEY, scale);
    } catch (err) {
      console.warn('Could not save scale preference', err);
    }
  },

  loadScale() {
    try {
      return localStorage.getItem(SCALE_KEY) || '5.0';
    } catch {
      return '5.0';
    }
  },
};


/* ============================================================
   5. EXPORT MODULE — Enhanced with error handling
   ============================================================ */

const Export = {
  toCSV(courses, result, scale) {
    try {
      if (courses.length === 0) {
        UI.toast('No courses to export.', 'error');
        return;
      }

      const classInfo = Calculator.classify(result.gpa, scale);
      const scaleLabel = GRADE_SCALES[scale].label;

      const weighted = courses.some(c => Calculator.bonusOf(c) > 0);            // add a Bonus column only when used (#9)
      const header = ['Course Title', 'Course Code', 'Units', 'Grade', ...(weighted ? ['Bonus'] : []), 'Grade Points', 'Status'];

      const rows = courses.map(c => {
        const unit = parseFloat(c.unit);
        const gp = Calculator.effectiveGP(c, scale);
        const pts = (unit > 0 && gp !== null) ? (unit * gp).toFixed(2) : '';
        return [c.title || '', c.code || '', c.unit || '', c.grade || '', ...(weighted ? [Calculator.bonusOf(c) || ''] : []), pts, statusOf(c) ? STATUSES[c.status].label : 'Graded'];
      });

      const summary = [
        [],
        ['Grading Scale', `${scaleLabel} Scale`],
        ['Total Units', result.totalUnits],
        ['Total Grade Points', result.totalPoints.toFixed(2)],
        ['GPA', result.gpa.toFixed(2)],
        ['Classification', classInfo ? classInfo.label : '—'],
        ['Generated', new Date().toISOString()],   // locale-independent, no commas
      ];

      // Escape every cell exactly once, here (rows above are raw values now).
      // BOM makes Excel read UTF-8 correctly (the "—" character).
      const csvContent = '\uFEFF' + [header, ...rows, ...summary]
        .map(row => row.map(v => this._csvEscape(v)).join(','))
        .join('\r\n');

      this._downloadFile(csvContent, 'gpa-report.csv', 'text/csv;charset=utf-8;');
      UI.toast('CSV downloaded!', 'success');
    } catch (err) {
      console.error('CSV export error:', err);
      UI.toast('Failed to export CSV. Please try again.', 'error');
    }
  },

  toPDF(courses, result, scale) {
    try {
      if (courses.length === 0) {
        UI.toast('No courses to export.', 'error');
        return;
      }

      if (typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
        UI.toast('PDF library not available — using print mode.', 'info');
        window.print();
        return;
      }

      const { jsPDF } = window.jspdf || window;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      const classInfo = Calculator.classify(result.gpa, scale);
      const scaleLabel = GRADE_SCALES[scale].label;
      const pageW = doc.internal.pageSize.getWidth();

      /* Header */
      doc.setFillColor(8, 12, 24);
      doc.rect(0, 0, pageW, 35, 'F');

      doc.setTextColor(52, 211, 153);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.text('GPA Calculator Pro', 14, 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(180, 190, 210);
      doc.text('Academic Performance Report', 14, 23);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 29);

      /* GPA Summary Box */
      doc.setFillColor(20, 30, 53);
      doc.roundedRect(14, 42, pageW - 28, 32, 3, 3, 'F');

      doc.setTextColor(52, 211, 153);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(26);
      doc.text(result.gpa.toFixed(2), 24, 60);

      doc.setFontSize(9);
      doc.setTextColor(180, 190, 210);
      doc.text(`out of ${scaleLabel}`, 24, 66);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text(classInfo ? classInfo.label : '—', 70, 58);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(180, 190, 210);
      doc.text(`Total Units: ${result.totalUnits}   |   Grade Points: ${result.totalPoints.toFixed(2)}   |   Scale: ${scaleLabel}`, 70, 65);

      /* Course Table */
      const weighted = courses.some(c => Calculator.bonusOf(c) > 0);
      const tableBody = courses
        .filter(c => c.title || c.unit || c.grade || statusOf(c))
        .map(c => {
          const unit = parseFloat(c.unit);
          const gp = Calculator.effectiveGP(c, scale);
          const pts = (unit > 0 && gp !== null) ? (unit * gp).toFixed(2) : '—';
          return [
            c.title || '—',
            c.code || '—',
            c.unit || '—',
            c.grade || '—',
            ...(weighted ? [Calculator.bonusOf(c) ? `+${Calculator.bonusOf(c)}` : '—'] : []),
            gp !== null ? String(gp) : '—',
            pts,
            statusOf(c) ? STATUSES[c.status].label : 'Graded',
          ];
        });

      doc.autoTable({
        startY: 82,
        head: [['Course Title', 'Code', 'Units', 'Grade', ...(weighted ? ['Bonus'] : []), 'GP/Unit', 'Total GP', 'Status']],
        body: tableBody,
        theme: 'grid',
        headStyles: {
          fillColor: [20, 30, 53],
          textColor: [52, 211, 153],
          fontStyle: 'bold',
          fontSize: 9,
        },
        bodyStyles: {
          fontSize: 9,
          textColor: [30, 30, 30],
        },
        alternateRowStyles: {
          fillColor: [245, 248, 255],
        },
        styles: {
          cellPadding: 3,
          lineColor: [220, 225, 240],
          lineWidth: 0.2,
        },
        margin: { left: 14, right: 14 },
      });

      const finalY = doc.lastAutoTable.finalY + 6;
      doc.setFontSize(8);
      doc.setTextColor(160, 170, 185);
      doc.text('Generated by GPA Calculator Pro', 14, finalY);

      doc.save('gpa-report.pdf');
      UI.toast('PDF downloaded!', 'success');
    } catch (err) {
      console.error('PDF generation failed:', err);
      UI.toast('PDF generation failed. Attempting print fallback...', 'error');
      try {
        window.print();
      } catch (printErr) {
        console.error('Print fallback failed:', printErr);
      }
    }
  },

  /** One CSV with every course, a per-semester summary, and the cumulative totals (#10). */
  transcriptCSV(t = Transcript.build(Storage.loadSemesters(), State.scale, State.repeatRule)) {
    try {
      if (t.semesters.length === 0) {
        UI.toast(`No saved semesters on the ${t.scaleLabel} scale to export.`, 'error');
        return;
      }
      const day = d => (isNaN(new Date(d)) ? '' : new Date(d).toISOString().slice(0, 10));
      const courseRows = t.semesters.flatMap(s => s.courses.map(c => [
        s.name, c.title, c.code, c.unit, c.grade,
        c.gp !== null ? c.gp : '',
        c.points !== null ? c.points.toFixed(2) : '',
        !c.valid ? 'No grade' : c.counted ? 'Yes' : 'No (repeat)',
      ]));
      const semRows = t.semesters.map(s => [s.name, day(s.savedAt), s.units, s.points.toFixed(2), s.gpa.toFixed(2), s.cumulativeGpa.toFixed(2)]);
      const rows = [
        ['Semester', 'Course Title', 'Course Code', 'Units', 'Grade', 'GP/Unit', 'Grade Points', 'Counted in GPA'],
        ...courseRows,
        [],
        ['Semester', 'Date Saved', 'Units', 'Grade Points', 'Semester GPA', 'Cumulative GPA'],
        ...semRows,
        [],
        ['Grading Scale', `${t.scaleLabel} Scale`],
        ['Retake Rule', t.ruleLabel],
        ['Total Units', t.totalUnits],
        ['Total Grade Points', t.totalPoints.toFixed(2)],
        ['CGPA', t.cgpa.toFixed(2)],
        ['Classification', t.classification ? t.classification.label : '—'],
        ['Semesters Included', t.semesters.length],
        ['Semesters On Other Scales (not included)', t.omittedOtherScale],
        ['Repeated Attempts Not Counted', t.repeatsIgnored],
        ['Generated', new Date().toISOString()],
      ];
      const csv = '\uFEFF' + rows.map(r => r.map(v => this._csvEscape(v)).join(',')).join('\r\n');
      this._downloadFile(csv, 'gpa-transcript.csv', 'text/csv;charset=utf-8;');
      UI.toast('Transcript CSV downloaded!', 'success');
    } catch (err) {
      console.error('Transcript CSV error:', err);
      UI.toast('Failed to export the transcript. Please try again.', 'error');
    }
  },

  /** One PDF with every semester's courses, per-semester GPA, CGPA and classification (#10). */
  transcriptPDF(t = Transcript.build(Storage.loadSemesters(), State.scale, State.repeatRule)) {
    try {
      if (t.semesters.length === 0) {
        UI.toast(`No saved semesters on the ${t.scaleLabel} scale to export.`, 'error');
        return;
      }
      if (typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
        UI.toast('PDF library not available. Try the CSV transcript instead.', 'error');
        return;
      }
      const { jsPDF } = window.jspdf || window;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();

      doc.setFillColor(8, 12, 24);
      doc.rect(0, 0, pageW, 35, 'F');
      doc.setTextColor(52, 211, 153);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.text('Academic Transcript', 14, 16);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(180, 190, 210);
      doc.text('GPA Calculator Pro', 14, 23);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 29);

      doc.setFillColor(20, 30, 53);
      doc.roundedRect(14, 42, pageW - 28, 32, 3, 3, 'F');
      doc.setTextColor(52, 211, 153);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(26);
      doc.text(t.cgpa.toFixed(2), 24, 60);
      doc.setFontSize(9);
      doc.setTextColor(180, 190, 210);
      doc.text(`CGPA out of ${t.scaleLabel}`, 24, 66);
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text(t.classification ? t.classification.label : '—', 80, 58);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(180, 190, 210);
      doc.text(`Total Units: ${t.totalUnits}   |   Grade Points: ${t.totalPoints.toFixed(2)}   |   ${t.semesters.length} semester${t.semesters.length !== 1 ? 's' : ''}`, 80, 65);
      doc.text(t.ruleLabel, 80, 70);

      let y = 84;
      const ensure = need => { if (y + need > pageH - 16) { doc.addPage(); y = 18; } };
      for (const s of t.semesters) {
        ensure(30);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(20, 30, 53);
        doc.text(s.name, 14, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(110, 120, 140);
        doc.text(`Semester GPA ${s.gpa.toFixed(2)}   |   Cumulative ${s.cumulativeGpa.toFixed(2)}   |   ${s.units} units`, pageW - 14, y, { align: 'right' });

        doc.autoTable({
          startY: y + 3,
          head: [['Course Title', 'Code', 'Units', 'Grade', 'GP/Unit', 'Total GP', 'Counted']],
          body: s.courses.map(c => [
            c.title || '—', c.code || '—', c.unit || '—', c.grade || '—',
            c.gp !== null ? String(c.gp) : '—',
            c.points !== null ? c.points.toFixed(2) : '—',
            !c.valid ? '—' : c.counted ? 'Yes' : 'No (repeat)',
          ]),
          theme: 'grid',
          headStyles: { fillColor: [20, 30, 53], textColor: [52, 211, 153], fontStyle: 'bold', fontSize: 8 },
          bodyStyles: { fontSize: 8, textColor: [30, 30, 30] },
          alternateRowStyles: { fillColor: [245, 248, 255] },
          styles: { cellPadding: 2, lineColor: [220, 225, 240], lineWidth: 0.2 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      const notes = [];
      if (t.omittedOtherScale) notes.push(`${t.omittedOtherScale} saved semester${t.omittedOtherScale !== 1 ? 's' : ''} on other grading scales not included.`);
      if (t.repeatsIgnored) notes.push(`${t.repeatsIgnored} repeated attempt${t.repeatsIgnored !== 1 ? 's' : ''} listed but not counted.`);
      ensure(8 + notes.length * 5);
      doc.setFontSize(8);
      doc.setTextColor(110, 120, 140);
      notes.forEach((n, i) => doc.text(n, 14, y + i * 5));
      doc.text('Generated by GPA Calculator Pro', 14, y + notes.length * 5 + 3);

      doc.save('gpa-transcript.pdf');
      UI.toast('Transcript PDF downloaded!', 'success');
    } catch (err) {
      console.error('Transcript PDF error:', err);
      UI.toast('Transcript PDF failed. Try the CSV transcript instead.', 'error');
    }
  },

  _csvEscape(value) {
    let str = String(value ?? '');
    if (/^[=+\-@]/.test(str) && isNaN(Number(str))) str = "'" + str; // formula-injection guard
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  },

  _downloadFile(content, filename, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download failed:', err);
      UI.toast('Download failed. Please try again.', 'error');
    }
  },
};


/* ============================================================
   6. IMPORT MODULE — NEW: CSV & JSON import
   ============================================================ */

const Import = {
  /** Quote-aware CSV tokenizer. Stops at the first blank line (export summary block). */
  _tokenize(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.every(c => c.trim() === '')) break;   // blank line = end of course table
        rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); if (!row.every(c => c.trim() === '')) rows.push(row); }
    return rows;
  },

  /** Validate one raw record against the active scale. Returns { course } or { error }. */
  _validate(raw, label) {
    const title = String(raw.title ?? '').trim();
    const code = String(raw.code ?? '').trim();
    const unit = String(raw.unit ?? '').trim();
    let grade = String(raw.grade ?? '').trim().toUpperCase();
    const scale = GRADE_SCALES[State.scale];
    // Status: an explicit status column, or a non-letter "grade" such as P, W, IP, AU (#8)
    let status = parseStatus(raw.status);
    if (!status && grade && !(grade in scale.grades)) status = parseStatus(grade);
    if (status) grade = '';

    if (!title) return { error: `${label}: missing course title` };
    const n = parseFloat(unit);
    if (isNaN(n) || n <= 0 || n > 50) return { error: `${label}: units "${unit}" must be a number between 0 and 50` };
    if (grade && !(grade in scale.grades)) {
      const valid = Object.keys(scale.grades).join(', ');
      return { error: `${label}: grade "${raw.grade}" is not valid on the ${State.scale} scale (use ${valid})` };
    }
    const bonusRaw = String(raw.bonus ?? '').trim();
    const bonus = bonusRaw === '' ? NaN : parseFloat(bonusRaw);
    if (bonusRaw !== '' && (isNaN(bonus) || bonus < 0 || bonus > MAX_BONUS)) {
      return { error: `${label}: bonus "${bonusRaw}" must be a number from 0 to ${MAX_BONUS}` };
    }
    return { course: { id: State.nextId(), title, code, unit: String(n), grade, ...(status ? { status } : {}), ...(bonus > 0 ? { bonus: String(bonus) } : {}) } };
  },

  parseCSV(text) {
    const rows = this._tokenize(text);
    if (rows.length < 2) throw new Error('CSV must have a header row and at least one data row');
    const header = rows[0].map(h => h.trim().toLowerCase());
    const col = names => header.findIndex(h => names.includes(h));
    const idx = {
      title: col(['title', 'course', 'course title']),
      code: col(['code', 'course code']),
      unit: col(['unit', 'units', 'credit', 'credits']),
      grade: col(['grade']),
      status: col(['status']),
      bonus: col(['bonus', 'bonus points', 'weight bonus']),
    };
    if (idx.title < 0 || idx.unit < 0) throw new Error('CSV needs "Course Title" and "Units" columns');

    const courses = [], errors = [];
    rows.slice(1).forEach((r, i) => {
      const res = this._validate({
        title: r[idx.title], code: idx.code >= 0 ? r[idx.code] : '',
        unit: r[idx.unit], grade: idx.grade >= 0 ? r[idx.grade] : '',
        status: idx.status >= 0 ? r[idx.status] : '',
        bonus: idx.bonus >= 0 ? r[idx.bonus] : '',
      }, `Row ${i + 2}`);
      res.error ? errors.push(res.error) : courses.push(res.course);
    });
    return { courses, errors };
  },

  parseJSON(text) {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : data?.courses;
    if (!Array.isArray(list)) throw new Error('Invalid JSON: expected an array or { "courses": [...] }');
    const courses = [], errors = [];
    list.forEach((c, i) => {
      const res = this._validate({
        title: c.title ?? c.name, code: c.code, unit: c.unit ?? c.units, grade: c.grade, status: c.status,
        title: c.title ?? c.name, code: c.code, unit: c.unit ?? c.units, grade: c.grade, bonus: c.bonus,
      }, `Item ${i + 1}`);
      res.error ? errors.push(res.error) : courses.push(res.course);
    });
    return { courses, errors };
  },

  /** Append courses to the list as one undoable step (also used by result scanning). */
  addCourses(courses) {
    UndoManager.saveState();
    // Drop the untouched blank starter row if present
    State.courses = State.courses.filter(c => c.title || c.unit || c.grade || statusOf(c));
    State.courses.push(...courses);
    UI.renderCourseList();
    UI.updateDashboard();
  },

  async handleImport(file) {
    try {
      if (!file) return;
      const text = await file.text();
      const isJSON = file.type === 'application/json' || file.name.toLowerCase().endsWith('.json');
      const { courses, errors } = isJSON ? this.parseJSON(text) : this.parseCSV(text);

      if (errors.length) {
        console.warn('Import issues:\n' + errors.join('\n'));
        const shown = errors.slice(0, 2).join(' · ') + (errors.length > 2 ? ` (+${errors.length - 2} more, see console)` : '');
        UI.toast(`${courses.length} imported, ${errors.length} skipped — ${shown}`, courses.length ? 'info' : 'error');
      }
      if (courses.length === 0) {
        if (!errors.length) UI.toast('No courses found in file', 'info');
        return;
      }

      this.addCourses(courses);
      if (!errors.length) UI.toast(`${courses.length} course${courses.length !== 1 ? 's' : ''} imported!`, 'success');
    } catch (error) {
      console.error('Import error:', error);
      UI.toast(`Import failed: ${error.message}`, 'error');
    }
  },
};


/* ============================================================
   SCAN. Result sheet photo / PDF to courses (#16)
   Text is recognised on the device (Tesseract.js, PDF.js); nothing is uploaded.
   ============================================================ */
const ScanParser = {
  CODE: /\b([A-Za-z]{2,4})[\s\-–]?([0-9OoIl]{3})([A-Za-z]?)\b/,

  /** Turn recognised text into course rows to review. Pure: no DOM, no network. */
  parse(text, scale = State.scale, existing = []) {
    const valid = new Set(Object.keys((GRADE_SCALES[scale] || GRADE_SCALES['5.0']).grades));
    const lines = String(text || '').split(/\r?\n/)
      .map(l => l.replace(/[|¦│┃_\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    let rows = lines.map(l => this._line(l, valid, true)).filter(Boolean);
    if (!rows.length) rows = lines.map(l => this._line(l, valid, false)).filter(Boolean);   // sheets with no code column

    const seen = new Set(existing.map(c => (c.code || '').replace(/\s/g, '').toUpperCase()).filter(Boolean));
    rows.forEach(r => {
      const key = r.code.replace(/\s/g, '');
      if (key && seen.has(key)) { r.issues.push('Already listed'); r.include = false; }
      if (key) seen.add(key);
    });
    return rows;
  },

  _line(line, valid, needCode) {
    let code = '', rest = line;
    const m = needCode ? line.match(this.CODE) : null;
    if (needCode) {
      if (!m) return null;
      const digits = m[2].replace(/[Oo]/g, '0').replace(/[Il]/g, '1');
      if (!/[0-9]/.test(m[2]) || m.index > 6) return null;                     // "ALL" is not a course code; the code is the first column
      code = `${m[1].toUpperCase()} ${digits}${(m[3] || '').toUpperCase()}`;
      rest = line.slice(m.index + m[0].length).trim();
    }
    const tokens = rest.split(' ').filter(Boolean);
    const isUnit = t => /^[1-9]$/.test(t);
    const isGrade = t => /^[A-Fa-f][+-]?$/.test(t) || /^([A-Fa-f])\1$/i.test(t);          // OCR sometimes reads "C" as "c" or "Cc"

    // units = first single digit that has a grade letter somewhere after it
    let ui = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (isUnit(tokens[i]) && tokens.slice(i + 1).some(isGrade)) { ui = i; break; }
    }
    if (!needCode && ui < 1) return null;
    let gi = -1;
    if (ui >= 0) gi = tokens.findIndex((t, i) => i > ui && isGrade(t));
    else gi = tokens.findIndex(isGrade);
    if (needCode === false && gi < 0) return null;

    const titleEnd = ui >= 0 ? ui : (gi >= 0 ? gi : tokens.length);
    const title = tokens.slice(0, titleEnd).join(' ').replace(/^[\-–:.,;]+|[\-–:.,;]+$/g, '').trim();
    if (!needCode && title.replace(/[^A-Za-z]/g, '').length < 4) return null;
    if (/^(total|tcp|tnu|gpa|cgpa|session|semester)\b/i.test(title)) return null;

    const rawToken = gi >= 0 ? tokens[gi] : '';
    const rawGrade = rawToken.replace(/^([A-Fa-f])\1$/i, '$1').replace(/^[a-f]/, ch => ch.toUpperCase());
    const unsure = !!rawToken && rawToken !== rawGrade;                          // lower-case or doubled: the reader was guessing
    const grade = valid.has(rawGrade) ? rawGrade : '';
    const unit = ui >= 0 ? tokens[ui] : '';
    const issues = [];
    if (!title) issues.push('No title found');
    if (!unit) issues.push('Units not found');
    if (!grade) issues.push(rawGrade ? `Grade "${rawGrade}" is not on this scale` : 'Grade not found');
    if (unsure && grade) issues.push('Check the grade');
    return { title, code, unit, grade, include: !!(unit && grade && (title || code)) && !unsure, issues };
  },
};

const Scan = {
  BASE: 'assets/vendor/ocr/',
  _loaded: {},
  _worker: null,

  _script(name) {
    if (!this._loaded[name]) {
      this._loaded[name] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = this.BASE + name;
        el.onload = resolve;
        el.onerror = () => { delete this._loaded[name]; reject(new Error('Could not load the scanner. Check your connection once, then it works offline.')); };
        document.head.appendChild(el);
      });
    }
    return this._loaded[name];
  },

  /** Size the photo for OCR, flatten the lighting and wipe table borders, which otherwise confuse the reader. */
  async _prepare(blob) {
    const bmp = await createImageBitmap(blob);
    const longest = Math.max(bmp.width, bmp.height);
    const k = longest > 2600 ? 2600 / longest : longest < 1500 ? 1500 / longest : 1;     // not too big (slow), not too small (blurry)
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    let out = c;
    try {
      const angle = this.skewAngle(c);                                               // phone photos are rarely square to the page
      if (Math.abs(angle) >= 0.3) {
        out = document.createElement('canvas');
        out.width = w; out.height = h;
        const o = out.getContext('2d', { willReadFrequently: true });
        o.fillStyle = '#fff'; o.fillRect(0, 0, w, h);
        o.translate(w / 2, h / 2); o.rotate((-angle * Math.PI) / 180); o.translate(-w / 2, -h / 2);
        o.drawImage(c, 0, 0);
      }
      const img = out.getContext('2d').getImageData(0, 0, w, h);
      this.binarize(img.data, w, h);
      out.getContext('2d').putImageData(img, 0, 0);
    } catch (err) { console.warn('Scan: clean-up skipped', err); }                 // fall back to the plain image
    return out;
  },

  /** Tilt of the text lines in degrees (-5..5): the angle that makes the rows of dark pixels most distinct. */
  skewAngle(canvas) {
    const k = 480 / Math.max(canvas.width, canvas.height);
    const w = Math.max(1, Math.round(canvas.width * k)), h = Math.max(1, Math.round(canvas.height * k));
    const t = document.createElement('canvas');
    t.width = w; t.height = h;
    const tc = t.getContext('2d', { willReadFrequently: true });
    tc.drawImage(canvas, 0, 0, w, h);
    const d = tc.getImageData(0, 0, w, h).data;
    let total = 0;
    for (let i = 0; i < w * h; i++) total += d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    const cut = (total / (w * h)) * 0.8, pts = [];
    for (let i = 0; i < w * h; i++) if (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114 < cut) pts.push([i % w, (i / w) | 0]);
    if (pts.length < 50) return 0;
    let best = 0, bestScore = -1;
    for (let a = -5; a <= 5.001; a += 0.25) {
      const sin = Math.sin((a * Math.PI) / 180), cos = Math.cos((a * Math.PI) / 180);
      const hist = new Float64Array(h * 2 + 2);
      for (const [x, y] of pts) hist[Math.max(0, Math.min(h * 2, Math.round(y * cos - x * sin) + h / 2 | 0))]++;
      let score = 0;
      for (const v of hist) score += v * v;
      if (score > bestScore) { bestScore = score; best = a; }
    }
    return best;
  },

  /** In place: grayscale, local-contrast threshold (copes with shadows), then erase long straight lines. */
  binarize(d, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, n = w * h; i < n; i++) g[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
    // local mean via integral image
    const W = w + 1, sum = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
    }
    const r = Math.max(8, Math.round(Math.min(w, h) / 40));
    const dark = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const area = (x1 - x0) * (y1 - y0);
        const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / area;
        dark[y * w + x] = g[y * w + x] < mean * 0.85 ? 1 : 0;
      }
    }
    // erase long horizontal and vertical runs (table borders); characters are never this long
    const minRun = Math.max(40, Math.round(Math.min(w, h) * 0.05));
    const wipe = (start, step, len, stepAcross) => {
      let run = 0;
      for (let i = 0; i <= len; i++) {
        const v = i < len ? dark[start + i * step] : 0;
        if (v) run++;
        else {
          if (run >= minRun) for (let t = i - run; t < i; t++) for (let a = -1; a <= 1; a++) {
            const idx = start + t * step + a * stepAcross;
            if (idx >= 0 && idx < dark.length) dark[idx] = 0;
          }
          run = 0;
        }
      }
    };
    for (let y = 0; y < h; y++) wipe(y * w, 1, w, w);
    for (let x = 0; x < w; x++) wipe(x, w, h, 1);
    for (let i = 0, n = w * h; i < n; i++) { const v = dark[i] ? 0 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  },

  async _ocr(source, onStatus) {
    await this._script('tesseract.min.js');
    if (!this._worker) {
      this._worker = await Tesseract.createWorker('eng', 1, {
        workerPath: this.BASE + 'worker.min.js',
        corePath: this.BASE,
        langPath: this.BASE,
        gzip: true,
        logger: m => { if (m.status === 'recognizing text') onStatus?.(`Reading… ${Math.round(m.progress * 100)}%`); },
      });
      await this._worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' });
    }
    const { data } = await this._worker.recognize(source);
    return data.text || '';
  },

  async _pdf(file, onStatus) {
    await this._script('pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = this.BASE + 'pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = Math.min(doc.numPages, 10);
    let out = '';
    for (let n = 1; n <= pages; n++) {
      onStatus?.(`Reading page ${n} of ${pages}…`);
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const rows = new Map();                                   // group text pieces by their line (y position)
      content.items.forEach(it => {
        const y = Math.round(it.transform[5] / 3);
        (rows.get(y) || rows.set(y, []).get(y)).push(it);
      });
      const text = [...rows.entries()].sort((a, b) => b[0] - a[0])
        .map(([, its]) => its.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ')).join('\n');
      if (text.replace(/\s/g, '').length > 30) { out += text + '\n'; continue; }
      const vp = page.getViewport({ scale: 2.5 });               // a scanned PDF: no text layer, so read the picture
      const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      out += (await this._ocr(await this._prepare(c), s => onStatus?.(`Page ${n} of ${pages}: ${s}`))) + '\n';
    }
    return out;
  },

  /** File (image or PDF) to recognised text. */
  async read(file, onStatus) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (isPdf) return this._pdf(file, onStatus);
    onStatus?.('Preparing image…');
    const canvas = await this._prepare(file);
    onStatus?.('Starting the reader (first time takes a moment)…');
    return this._ocr(canvas, onStatus);
  },

  // ── Review dialog ──
  rows: [],

  open() {
    this.rows = [];
    this._show('pick');
    document.getElementById('scan-modal').hidden = false;
  },
  close() {
    document.getElementById('scan-modal').hidden = true;
    document.getElementById('scan-file').value = '';
  },

  _show(step) {
    ['pick', 'busy', 'review'].forEach(n => document.getElementById(`scan-${n}`).classList.toggle('hidden', n !== step));
  },

  async handleFile(file) {
    if (!file) return;
    const status = document.getElementById('scan-status');
    this._show('busy');
    status.textContent = 'Loading…';
    try {
      const text = await this.read(file, s => { status.textContent = s; });
      document.getElementById('scan-raw').value = text;
      this.rows = ScanParser.parse(text, State.scale, State.courses);
      this._renderReview();
      this._show('review');
    } catch (err) {
      console.error('Scan error:', err);
      this._show('pick');
      UI.toast(err.message || 'Could not read that file', 'error');
    }
  },

  _renderReview() {
    const body = document.getElementById('scan-rows');
    const grades = Object.entries(GRADE_SCALES[State.scale].grades).sort((a, b) => b[1] - a[1]).map(([g]) => g);
    const esc = t => UI._escape(t);
    document.getElementById('scan-empty').classList.toggle('hidden', this.rows.length > 0);
    document.getElementById('scan-table-wrap').classList.toggle('hidden', this.rows.length === 0);
    body.innerHTML = this.rows.map((r, i) => `
      <tr data-i="${i}" class="${r.issues.length ? 'scan-warn' : ''}">
        <td><input type="checkbox" class="scan-inc" aria-label="Include row ${i + 1}" ${r.include ? 'checked' : ''}></td>
        <td><input class="field-input scan-title" placeholder="Title" aria-label="Title, row ${i + 1}" value="${esc(r.title)}"></td>
        <td><input class="field-input scan-code" placeholder="Code" aria-label="Code, row ${i + 1}" value="${esc(r.code)}"></td>
        <td><input class="field-input scan-unit" placeholder="Units" type="number" min="0" max="20" step="1" inputmode="numeric" aria-label="Units, row ${i + 1}" value="${esc(r.unit)}"></td>
        <td><select class="field-input scan-grade" aria-label="Grade, row ${i + 1}"><option value="">—</option>${grades.map(g => `<option ${g === r.grade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></td>
        <td class="scan-note">${esc(r.issues.join('; '))}</td>
      </tr>`).join('');
    this._count();
  },

  _collect() {
    return [...document.querySelectorAll('#scan-rows tr')].map(tr => ({
      include: tr.querySelector('.scan-inc').checked,
      title: tr.querySelector('.scan-title').value.trim(),
      code: tr.querySelector('.scan-code').value.trim(),
      unit: tr.querySelector('.scan-unit').value.trim(),
      grade: tr.querySelector('.scan-grade').value,
    }));
  },

  _count() {
    const ready = this._collect().filter(r => r.include && r.unit && r.grade).length;
    const btn = document.getElementById('scan-add');
    btn.disabled = ready === 0;
    btn.textContent = ready ? `Add ${ready} course${ready !== 1 ? 's' : ''}` : 'Add courses';
  },

  commit() {
    const chosen = this._collect().filter(r => r.include && r.unit && r.grade)
      .map(r => ({ title: r.title, code: r.code, unit: r.unit, grade: r.grade }));
    if (!chosen.length) return;
    Import.addCourses(chosen);
    UI.toast(`${chosen.length} course${chosen.length !== 1 ? 's' : ''} added from your scan. Check them before saving.`, 'success');
    this.close();
  },

  init() {
    document.getElementById('scan-btn')?.addEventListener('click', () => this.open());
    document.getElementById('scan-close')?.addEventListener('click', () => this.close());
    document.getElementById('scan-cancel')?.addEventListener('click', () => this.close());
    document.getElementById('scan-file')?.addEventListener('change', e => this.handleFile(e.target.files[0]));
    document.getElementById('scan-add')?.addEventListener('click', () => this.commit());
    const body = document.getElementById('scan-rows');
    body?.addEventListener('input', () => this._count());
    body?.addEventListener('change', () => this._count());
  },
};


/* ============================================================
   7. UNDO/REDO MANAGER — NEW
   ============================================================ */

const UndoManager = {
  stack: [],
  redoStack: [],
  maxSize: 20,

  _snapshot() {
    return {
      courses: JSON.parse(JSON.stringify(State.courses)),
      scale: State.scale,
      timestamp: Date.now(),
    };
  },

  _apply(snapshot) {
    State.courses = JSON.parse(JSON.stringify(snapshot.courses));
    State.scale = snapshot.scale;
    UI.renderCourseList();
    UI.updateDashboard();
    this.updateButtons();
  },

  /**
   * Save the current state for undo. Call this BEFORE making an edit.
   * A new edit invalidates anything that could have been redone.
   */
  saveState() {
    this.stack.push(this._snapshot());
    if (this.stack.length > this.maxSize) this.stack.shift();
    this.redoStack = [];
    this.updateButtons();
  },

  /** Restore the previous state; the state being left becomes redoable. */
  undo() {
    if (this.stack.length === 0) {
      UI.toast('Nothing to undo', 'info');
      return false;
    }
    this.redoStack.push(this._snapshot());
    if (this.redoStack.length > this.maxSize) this.redoStack.shift();
    this._apply(this.stack.pop());
    UI.toast('Changes undone', 'success');
    return true;
  },

  /** Re-apply the change that was last undone. */
  redo() {
    if (this.redoStack.length === 0) {
      UI.toast('Nothing to redo', 'info');
      return false;
    }
    this.stack.push(this._snapshot());
    if (this.stack.length > this.maxSize) this.stack.shift();
    this._apply(this.redoStack.pop());
    UI.toast('Change redone', 'success');
    return true;
  },

  /** Enable / disable the Undo and Redo buttons to match the stacks. */
  updateButtons() {
    const { undoBtn, redoBtn } = UI.els || {};
    if (undoBtn) undoBtn.disabled = this.stack.length === 0;
    if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
  },
};


/* ============================================================
   7b. DRAFT AUTOSAVE — keeps the in-progress semester across reloads (GitHub #5)
   Every change to State.courses reaches UI.updateDashboard(), which calls Draft.schedule().
   The write is debounced; pagehide / tab-hidden flush it immediately. A draft with no
   user-entered data is removed rather than stored. Draft.arm() is called once startup
   (including restore) has finished, so the blank starter row can't overwrite a real draft.
   ============================================================ */

const Draft = {
  DELAY: 500,
  _timer: null,
  _armed: false,

  _isBlank(courses) {
    return !courses.some(c => c.title || c.code || c.unit || c.grade || statusOf(c));
  },

  /** Write the draft now. Returns true if a draft was stored. Fails silently: autosave must never nag. */
  save(courses = State.courses, scale = State.scale, editingId = State.editingId) {
    if (WhatIf.active) return false;          // what-if edits are never persisted (#15)
    try {
      if (this._isBlank(courses)) {
        localStorage.removeItem(DRAFT_KEY);
        return false;
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        v: 1,
        scale,
        editingId: editingId || null,          // which saved semester these rows came from, if any (#6)
        savedAt: new Date().toISOString(),
        courses: courses.map(c => ({ title: c.title, code: c.code, unit: c.unit, grade: c.grade, status: statusOf(c), bonus: c.bonus || '' })),
      }));
      return true;
    } catch (err) {
      console.warn('GPA Pro: draft autosave failed', err);
      return false;
    }
  },

  /** Read and sanitise the stored draft. Returns { scale, courses } or null. */
  load() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.courses)) return null;
      const str = v => (v === undefined || v === null) ? '' : String(v);
      const courses = d.courses
        .filter(c => c && typeof c === 'object')
        .map(c => ({ title: str(c.title), code: str(c.code), unit: str(c.unit), grade: str(c.grade), status: statusOf(c), bonus: str(c.bonus) }));
      if (this._isBlank(courses)) return null;
      return { scale: str(d.scale), editingId: str(d.editingId), courses };
    } catch (err) {
      console.warn('GPA Pro: ignoring unreadable draft', err);
      return null;
    }
  },

  /** Load the draft into State (fresh ids). Returns true if one was restored; the caller redraws. */
  restore() {
    const d = this.load();
    if (!d) return false;
    let courses = d.courses;
    if (GRADE_SCALES[d.scale]) {
      State.scale = d.scale;                                        // draft's own scale
    } else {
      courses = Scales.reconcileGrades(courses, State.scale).courses;   // scale was deleted: drop grades that no longer exist
    }
    State.courses = courses.map(c => ({ id: State.nextId(), ...c }));
    // Keep "editing a saved semester" only if that semester still exists (Update may also change its scale)
    const target = d.editingId && Storage.loadSemesters().find(x => x.id === d.editingId);
    State.editingId = target ? target.id : null;
    return true;
  },

  clear() {
    clearTimeout(this._timer);
    this._timer = null;
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  },

  arm() { this._armed = true; },

  schedule() {
    if (!this._armed || typeof setTimeout === 'undefined') return;
    clearTimeout(this._timer);
    this._timer = setTimeout(() => { this._timer = null; this.save(); }, this.DELAY);
  },

  /** Write any pending change immediately (page hide / tab switch). */
  flush() {
    if (!this._armed) return;
    clearTimeout(this._timer);
    this._timer = null;
    this.save();
  },
};


/* ============================================================
   7c. TRANSCRIPT — whole-record export model (GitHub #10)
   Pure: takes the saved semesters, returns everything the CSV/PDF
   writers need. Only semesters on the ACTIVE scale are included
   (4.0 and 5.0 points are never mixed); the repeat rule is applied
   across semesters, so a superseded attempt is listed but not counted
   and the semester rows add up exactly to the CGPA.
   ============================================================ */

const Transcript = {
  RULE_LABELS: {
    all: 'All attempts count',
    latest: 'Retakes: latest attempt only',
    best: 'Retakes: best attempt only',
  },

  build(semesters, scale, rule = 'all') {
    const table = GRADE_SCALES[scale];
    const onScale = semesters.filter(s => s.scale === scale);
    const chrono = [...onScale].reverse();                       // storage is newest-first; same order Calculator.pool uses
    const omitted = semesters.length - onScale.length;

    const flat = chrono.flatMap(s => s.courses || []);
    const counted = new Set(Calculator.resolveRepeats(flat, scale, rule));

    let runUnits = 0, runPoints = 0;
    const rows = chrono.map(sem => {
      const courses = (sem.courses || []).map(c => {
        const unit = parseFloat(c.unit);
        const gp = Calculator.gradePoint(c.grade, scale);
        const valid = Calculator._isValid(c, scale);
        return {
          title: c.title || '', code: c.code || '', unit: c.unit || '', grade: c.grade || '',
          gp: gp !== null ? gp : null,
          points: valid ? unit * gp : null,
          valid,
          counted: valid && counted.has(c),
        };
      });
      const r = Calculator.calculate((sem.courses || []).filter(c => counted.has(c)), scale);
      runUnits += r.totalUnits; runPoints += r.totalPoints;
      return {
        name: sem.name,
        savedAt: sem.savedAt,
        courses,
        units: r.totalUnits,
        points: r.totalPoints,
        gpa: r.gpa,
        cumulativeGpa: runUnits > 0 ? Math.round((runPoints / runUnits) * 100) / 100 : 0,
      };
    });

    const cgpa = runUnits > 0 ? Math.round((runPoints / runUnits) * 100) / 100 : 0;
    const total = rows.reduce((n, r) => n + r.courses.filter(c => c.valid).length, 0);
    const used = rows.reduce((n, r) => n + r.courses.filter(c => c.counted).length, 0);
    return {
      scale,
      scaleLabel: table ? table.label : scale,
      rule,
      ruleLabel: this.RULE_LABELS[rule] || this.RULE_LABELS.all,
      semesters: rows,
      totalUnits: runUnits,
      totalPoints: Math.round(runPoints * 100) / 100,
      cgpa,
      classification: rows.length && runUnits > 0 ? Calculator.classify(cgpa, scale) : null,
      omittedOtherScale: omitted,
      repeatsIgnored: total - used,
    };
  },
};


/* ============================================================
   8. CGPA MODULE — NEW: Cumulative GPA tracking
   ============================================================ */

const CGPA = {
  /** CGPA over saved semesters on ONE scale (4.0 and 5.0 points are never mixed). */
  calculate(scale = State.scale, rule = State.repeatRule) {
    const sems = Storage.loadSemesters().filter(s => s.scale === scale);      // newest-first
    const perSem = sems.map(s => Calculator.calculate(s.courses || [], scale)).filter(r => r.totalUnits > 0);
    if (perSem.length === 0) return { cgpa: 0, count: 0, trend: null };

    const pooled = Calculator.pool(sems, scale, rule);
    const cgpa = pooled.units > 0 ? pooled.points / pooled.units : 0;

    let trend = null;
    if (perSem.length > 1) {
      const [latest, previous] = perSem.map(r => r.gpa);
      trend = latest > previous + 0.1 ? 'improving' : latest < previous - 0.1 ? 'declining' : 'stable';
    }
    return { cgpa, count: perSem.length, trend };
  },
  otherScaleCount(scale = State.scale) {
    return Storage.loadSemesters().filter(s => s.scale !== scale).length;
  },

  /**
   * One row per grading scale that has saved semesters, the active scale first.
   * Scales are never mixed, so each gets its own CGPA (#13).
   * `known` is false when the scale was deleted: its grades can't be evaluated any more.
   */
  breakdown(active = State.scale, rule = State.repeatRule) {
    const sems = Storage.loadSemesters();
    const ids = [...new Set(sems.map(s => s.scale))];
    const rows = ids.map(id => {
      const known = Object.hasOwn(GRADE_SCALES, id);
      const saved = sems.filter(s => s.scale === id).length;
      const r = known ? this.calculate(id, rule) : { cgpa: 0, count: 0, trend: null };
      return {
        scale: id,
        label: known ? GRADE_SCALES[id].label : id,
        known,
        saved,                       // saved semesters on this scale
        count: r.count,              // those with at least one gradable course
        cgpa: r.cgpa,
        trend: r.trend,
        active: id === active,
      };
    });
    return rows.sort((a, b) => (b.active - a.active) || (b.saved - a.saved));
  },

  /**
   * Update CGPA display in UI
   */
  updateDisplay() {
    try {
      const data = this.calculate();
      const cgpaDisplay = document.querySelector('#cgpa-display');
      const cgpaCount = document.querySelector('#cgpa-count');

      if (!cgpaDisplay || !cgpaCount) return;

      if (data.count === 0) {
        cgpaDisplay.textContent = '—';
        cgpaCount.textContent = 'Save semesters to see CGPA';
      } else {
        cgpaDisplay.textContent = data.cgpa.toFixed(2);

        let countText = `${data.count} semester${data.count !== 1 ? 's' : ''}`;
        if (data.trend) {
          const trendEmoji = data.trend === 'improving' ? '📈' : data.trend === 'declining' ? '📉' : '➡️';
          countText += ` • ${data.trend.charAt(0).toUpperCase() + data.trend.slice(1)} ${trendEmoji}`;
        }
        cgpaCount.textContent = countText;
      }
      this.renderBreakdown();
    } catch (err) {
      console.error('CGPA update failed:', err);
    }
  },

  /** List every scale's CGPA so it is clear which semesters the headline figure counts (#13). */
  renderBreakdown() {
    const box = document.getElementById('cgpa-breakdown');
    const summary = document.getElementById('cgpa-breakdown-summary');
    const list = document.getElementById('cgpa-breakdown-list');
    if (!box || !summary || !list) return;

    const rows = this.breakdown();
    const other = rows.filter(r => !r.active).reduce((n, r) => n + r.saved, 0);
    box.classList.toggle('hidden', other === 0);        // nothing to explain when only one scale is in use
    if (other === 0) return;

    summary.textContent = `${other} saved semester${other !== 1 ? 's' : ''} on other scales not counted above`;
    list.replaceChildren(...rows.map(r => {
      const li = document.createElement('li');
      const n = `${r.saved} semester${r.saved !== 1 ? 's' : ''}`;
      if (!r.known) li.textContent = `${r.label} — ${n}, scale no longer exists`;
      else if (r.count === 0) li.textContent = `${r.label} — ${n}, no graded courses`;
      else li.textContent = `${r.label} — CGPA ${r.cgpa.toFixed(2)} over ${n}`;
      if (r.active) li.textContent += ' (shown above)';
      return li;
    }));
  },
};

/* ============================================================
   HISTORY VIEW — search / sort / filter the saved semesters (#14)
   A view only: Storage order is never changed, so backup, restore,
   CGPA and the edit/rename/delete actions are unaffected.
   ============================================================ */

/* ============================================================
   TREND. GPA and CGPA across saved semesters (#15)
   ============================================================ */
const Trend = {
  /** Oldest-first points for ONE scale: each semester's GPA and the running CGPA after it. Scales are never mixed. */
  series(scale = State.scale, rule = State.repeatRule) {
    const oldest = Storage.loadSemesters().filter(s => s.scale === scale).reverse();
    const points = [];
    oldest.forEach((sem, i) => {
      const r = Calculator.calculate(sem.courses || [], scale, rule);
      if (r.totalUnits <= 0) return;
      const pool = Calculator.pool(oldest.slice(0, i + 1).reverse(), scale, rule);     // pool() wants newest-first
      points.push({
        name: String(sem.name || `Semester ${i + 1}`),
        gpa: r.gpa,
        cgpa: pool.units > 0 ? Math.round((pool.points / pool.units) * 100) / 100 : 0,
      });
    });
    return points;
  },

  /** An SVG line chart (solid line + circles = GPA, dashed line + squares = CGPA) with a plain-language summary. */
  svg(points, max, label) {
    const W = 600, H = 240, L = 40, R = 16, T = 16, B = 44;
    const iw = W - L - R, ih = H - T - B;
    const x = i => L + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1));
    const y = v => T + ih - (Math.max(0, Math.min(v, max)) / max) * ih;
    const esc = t => UI._escape(t);
    const path = key => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => f * max);
    const first = points[0], last = points[points.length - 1];
    const summary = `${label} trend over ${points.length} semesters. GPA went from ${first.gpa.toFixed(2)} to ${last.gpa.toFixed(2)}; CGPA from ${first.cgpa.toFixed(2)} to ${last.cgpa.toFixed(2)}, out of ${max}.`;
    const short = n => (n.length > 12 ? n.slice(0, 11) + '…' : n);
    return `<svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}">
      ${ticks.map(t => `<line class="trend-grid" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="trend-tick" x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${+t.toFixed(2)}</text>`).join('')}
      <path class="trend-line trend-cgpa" d="${path('cgpa')}"/>
      <path class="trend-line trend-gpa" d="${path('gpa')}"/>
      ${points.map((p, i) => `<g><title>${esc(p.name)}: GPA ${p.gpa.toFixed(2)}, CGPA ${p.cgpa.toFixed(2)}</title>
        <rect class="trend-dot trend-cgpa-dot" x="${(x(i) - 4).toFixed(1)}" y="${(y(p.cgpa) - 4).toFixed(1)}" width="8" height="8"/>
        <circle class="trend-dot trend-gpa-dot" cx="${x(i).toFixed(1)}" cy="${y(p.gpa).toFixed(1)}" r="4.5"/>
        <text class="trend-tick" x="${x(i).toFixed(1)}" y="${H - 22}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${esc(short(p.name))}</text></g>`).join('')}
    </svg>`;
  },

  render() {
    const box = document.getElementById('trend-section');
    if (!box) return;
    try {
      const points = this.series();
      box.classList.toggle('hidden', points.length < 2);
      if (points.length < 2) { box.innerHTML = ''; return; }
      const max = GRADE_SCALES[State.scale].max;
      const label = GRADE_SCALES[State.scale].label;
      const rows = points.map(p => `<tr><th scope="row">${UI._escape(p.name)}</th><td>${p.gpa.toFixed(2)}</td><td>${p.cgpa.toFixed(2)}</td></tr>`).join('');
      box.innerHTML = `
        <h3 class="trend-title">Trend <span class="trend-scale">${UI._escape(label)}</span></h3>
        <div class="trend-legend" aria-hidden="true"><span><i class="lg-gpa"></i> GPA</span><span><i class="lg-cgpa"></i> CGPA</span></div>
        ${this.svg(points, max, label)}
        <details class="trend-data"><summary>Show as table</summary>
          <table><thead><tr><th scope="col">Semester</th><th scope="col">GPA</th><th scope="col">CGPA</th></tr></thead><tbody>${rows}</tbody></table>
        </details>`;
    } catch (err) {
      console.error('Trend render failed:', err);
    }
  },
};

/* ============================================================
   WHAT-IF. Try grades without saving (#15)
   ============================================================ */
const WhatIf = {
  active: false,
  snapshot: null,          // the courses as they were when what-if started
  baseline: null,          // GPA of that snapshot

  enter() {
    if (this.active) return;
    this.snapshot = JSON.parse(JSON.stringify(State.courses));
    this.baseline = Calculator.calculate(this.snapshot, State.scale, State.repeatRule).gpa;
    this.active = true;
    this._sync();
    UI.toast('What-if mode: changes are not saved.', 'success');
  },

  /** Leave what-if. keep = true keeps the edited courses (and autosave resumes); false puts the originals back. */
  exit(keep = false) {
    if (!this.active) return;
    this.active = false;
    if (!keep) {
      State.courses = JSON.parse(JSON.stringify(this.snapshot));
      UI.renderCourseList();
    }
    this.snapshot = null;
    this._sync();
    UI.updateDashboard();
  },

  /** Difference between what-if GPA and the real one, rounded to 2 dp. */
  delta(current) { return Math.round((current - this.baseline) * 100) / 100; },

  refresh() {
    const el = document.getElementById('whatif-text');
    if (!this.active || !el) return;
    const now = Calculator.calculate(State.courses, State.scale, State.repeatRule).gpa;
    const d = this.delta(now);
    el.textContent = `What-if: GPA ${now.toFixed(2)} (real ${this.baseline.toFixed(2)}, ${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(2)}). Nothing here is saved.`;
  },

  _sync() {
    document.getElementById('whatif-banner')?.classList.toggle('hidden', !this.active);
    const btn = document.getElementById('whatif-btn');
    if (btn) { btn.setAttribute('aria-pressed', String(this.active)); btn.classList.toggle('active', this.active); }
    const scaleSel = document.getElementById('grading-scale');
    if (scaleSel) scaleSel.disabled = this.active;          // the snapshot belongs to one scale
    const save = document.getElementById('save-btn');
    if (save) { save.disabled = this.active; save.title = this.active ? 'Leave what-if mode to save' : 'Save semester to history (Ctrl+S)'; }
    this.refresh();
  },
};


const HistoryView = {
  query: '',
  sort: 'newest',
  scale: 'all',

  SORTS: {
    newest:   'Newest first',
    oldest:   'Oldest first',
    'gpa-high': 'GPA: high to low',
    'gpa-low':  'GPA: low to high',
    'name-az':  'Name: A to Z',
    'name-za':  'Name: Z to A',
  },

  /** GPA as a share of its scale's maximum, so 4.0 and 5.0 semesters sort fairly together. */
  _share(sem) {
    const max = GRADE_SCALES[sem.scale]?.max;
    return max ? sem.gpa / max : sem.gpa;
  },

  isDefault() {
    return !this.query.trim() && this.scale === 'all' && this.sort === 'newest';
  },

  /** Filtered and sorted copy of `semesters`. */
  apply(semesters) {
    const q = this.query.trim().toLowerCase();
    let out = semesters.filter(s =>
      (this.scale === 'all' || s.scale === this.scale) &&
      (!q || String(s.name).toLowerCase().includes(q)));

    const time = s => new Date(s.savedAt).getTime() || 0;
    const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });
    const cmp = {
      newest:     (a, b) => time(b) - time(a),
      oldest:     (a, b) => time(a) - time(b),
      'gpa-high': (a, b) => this._share(b) - this._share(a),
      'gpa-low':  (a, b) => this._share(a) - this._share(b),
      'name-az':  byName,
      'name-za':  (a, b) => byName(b, a),
    }[this.sort] || ((a, b) => time(b) - time(a));

    // Array.prototype.sort is stable; ties fall back to newest first
    return [...out].sort((a, b) => cmp(a, b) || (time(b) - time(a)));
  },

  reset() { this.query = ''; this.sort = 'newest'; this.scale = 'all'; },
};


/* ============================================================
   PLANNER MODULE — Target-GPA planner (Jira #18)
   Paste into js/app.js right after the CGPA module.
   Pure logic only: no DOM access, so it is unit-testable.
   ============================================================ */

const Planner = {
  /** Units/points already banked in saved semesters on the given scale. */
  standing(semesters, scale, rule = 'all') {
    const same = semesters.filter(s => s.scale === scale);
    const used = same.filter(s => Calculator.calculate(s.courses || [], scale).totalUnits > 0).length;
    const { units, points } = Calculator.pool(same, scale, rule);
    return {
      units, points, used, ignored: semesters.length - same.length,
      cgpa: units > 0 ? Math.round((points / units) * 100) / 100 : null,
    };
  },
  /** Class thresholds for the scale, best first: [{ label, min }] */
  classTargets(scale) {
    return (CLASSIFICATIONS[scale] ?? []).map(r => ({ label: r.label, min: r.min }));
  },

  /**
   * @param {object} p
   * @param {number} p.units    units already completed (saved semesters)
   * @param {number} p.points   grade points already earned
   * @param {{title:string, unit:number}[]} p.courses  planned courses
   * @param {number} p.target   target CGPA
   * @param {string} p.scale    '5.0' | '4.0'
   * @returns status: 'invalid' | 'secured' | 'reachable' | 'unreachable'
   *
   * The app rounds GPA to 2 d.p. before classifying, so a CGPA of 4.496 shows
   * as 4.50 and counts as First Class. The planner uses the same rule
   * (target - 0.005) so its advice matches what the app will display.
   */
  plan({ units = 0, points = 0, courses, target, scale }) {
    const round2 = x => Math.round((x + 1e-9) * 100) / 100;   // tiny nudge: 4.495 → 4.50, not 4.49
    const EPS = 1e-9;
    const table = GRADE_SCALES[scale];
    if (!table) return { status: 'invalid', message: 'Unknown grading scale.' };

    const list = (courses || []).filter(c => c && c.unit > 0);
    if (list.length === 0) {
      return { status: 'invalid', message: 'Add at least one planned course with units first.' };
    }
    if (!isFinite(target) || target <= 0 || target > table.max) {
      return { status: 'invalid', message: `Enter a target between 0 and ${table.max}.` };
    }

    const plannedUnits = list.reduce((s, c) => s + c.unit, 0);
    const totalUnits = units + plannedUnits;
    const needed = (target - 0.005) * totalUnits - points;   // points required from planned courses
    const required = needed / plannedUnits;                    // required average grade value

    const out = {
      status: 'reachable',
      target, scale,
      currentCGPA: units > 0 ? round2(points / units) : null,
      completedUnits: units,
      plannedUnits,
      requiredAverage: round2(Math.max(0, required)),
      maxAchievable: round2((points + table.max * plannedUnits) / totalUnits),
      minAchievable: round2(points / totalUnits),
      combos: [],
    };

    if (needed <= EPS) { out.status = 'secured'; return out; }
    if (required > table.max + EPS) { out.status = 'unreachable'; return out; }

    /* ── Example grade combinations ── */
    const grades = Object.entries(table.grades).sort((a, b) => a[1] - b[1]);   // ascending
    const [lowL, lowV] = grades[0];
    const [topL, topV] = grades[grades.length - 1];
    const val = g => table.grades[g];
    const pointsOf = g => g.reduce((s, x, i) => s + list[i].unit * val(x), 0);
    const meets = g => pointsOf(g) >= needed - EPS;
    const order = list.map((_, i) => i).sort((a, b) => list[b].unit - list[a].unit);   // biggest first
    const seen = new Set();

    const add = (label, g) => {
      const sig = g.join('');
      if (seen.has(sig) || !meets(g)) return;
      seen.add(sig);
      out.combos.push({
        label,
        assignments: list.map((c, i) => ({ title: c.title, unit: c.unit, grade: g[i] })),
        resultCGPA: round2((points + pointsOf(g)) / totalUnits),
      });
    };

    // 1. Steady: the same grade everywhere
    const uni = grades.find(([, v]) => v * plannedUnits >= needed - EPS)[0];
    add(`Steady: ${uni} in every course`, list.map(() => uni));

    // 2. Mixed: lower grade baseline, upgrade the biggest courses until the target is met
    const floor = [...grades].reverse().find(([, v]) => v <= required + EPS);
    if (floor && floor[0] !== uni) {
      const g = list.map(() => floor[0]);
      for (const i of order) { if (meets(g)) break; g[i] = uni; }
      add(`Mixed: mostly ${floor[0]}, ${uni} in the biggest courses`, g);
    }

    // 3. Stretch: top grade in the biggest courses, lowest grade on the rest
    {
      const g = list.map(() => lowL);
      for (const i of order) {
        if (meets(g)) break;
        const rem = needed - (pointsOf(g) - lowV * list[i].unit);
        if (topV * list[i].unit <= rem + EPS) { g[i] = topL; continue; }
        g[i] = grades.find(([, v]) => v * list[i].unit >= rem - EPS)[0];
        break;
      }
      add(`Stretch: ${topL} in the biggest courses, lighter grades elsewhere`, g);
    }

    return out;
  },
};

/* ============================================================
   SCALES MODULE — plus/minus + custom grading scales (Jira #19)
   Paste into js/app.js right after the Planner module.
   Registers extra scales INTO the existing GRADE_SCALES and
   CLASSIFICATIONS objects, so all existing code keeps working.
   ============================================================ */

const Scales = {
  KEY: 'gpapro_custom_scales',
  MAX_CUSTOM: 10,
  _fractions: [0.9, 0.7, 0.48, 0.3, 0.2],       // class boundaries as a share of the scale maximum (= the 5.0 bands)

  buildOptions(grades) {
    return Object.entries(grades)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([g, p]) => ({ value: g, label: `${g} — ${p}` }));
  },

  /** Class bands for any maximum, using the same proportions as the built-in 5.0 scale. */
  deriveBands(max) {
    const r2 = x => Math.round(x * 100) / 100;
    const mins = [...this._fractions.map(f => r2(max * f)), 0];
    return CLASSIFICATIONS['5.0'].map((t, i) => ({
      min: mins[i],
      max: i === 0 ? max : r2(mins[i - 1] - 0.01),
      label: t.label, cssClass: t.cssClass, desc: t.desc,
    }));
  },

  /** Validate a user/imported definition. Returns { ok, error } or { ok, clean }. */
  validate(def, { requireId = false } = {}) {
    const fail = error => ({ ok: false, error });
    const label = String(def?.label ?? '').replace(/[\u0000-\u001f<>]/g, '').trim();
    if (label.length < 1 || label.length > 24) return fail('Scale name must be 1–24 characters');

    const entries = Object.entries(def?.grades ?? {});
    if (entries.length < 2 || entries.length > 20) return fail('A scale needs between 2 and 20 grades');

    const grades = {};
    for (const [rawLabel, rawPts] of entries) {
      const g = String(rawLabel).trim().toUpperCase();
      if (!/^[A-Z][A-Z0-9+\-]{0,3}$/.test(g)) return fail(`Grade "${rawLabel}" is not valid (use 1–4 characters like A, B+, C-)`);
      if (Object.hasOwn(grades, g)) return fail(`Grade "${g}" appears twice`);
      const p = typeof rawPts === 'number' ? rawPts : parseFloat(rawPts);
      if (!isFinite(p) || p < 0 || p > 20) return fail(`Points for ${g} must be between 0 and 20`);
      if (Math.round(p * 100) / 100 !== p) return fail(`Points for ${g} can have at most 2 decimals`);
      grades[g] = p;
    }
    const max = Math.max(...Object.values(grades));
    if (max < 1) return fail('The highest grade must be worth at least 1 point');

    let id = String(def?.id ?? '');
    if (!/^custom_[a-z0-9]{4,20}$/.test(id)) {
      if (requireId) return fail('Missing or invalid scale id');
      id = 'custom_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    return { ok: true, clean: { id, label, max, grades } };
  },

  register(def, builtin = false, bands = null) {
    GRADE_SCALES[def.id] = {
      label: def.label, max: def.max, grades: { ...def.grades },
      options: this.buildOptions(def.grades), custom: !builtin,
    };
    CLASSIFICATIONS[def.id] = bands || this.deriveBands(def.max);
  },

  registerBuiltIns() {
    this.register({
      id: '4.0pm', label: '4.0 ±', max: 4,
      grades: { A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 },
    }, true, CLASSIFICATIONS['4.0']);
  },

  isCustom: id => !!GRADE_SCALES[id]?.custom,

  listCustom() {
    return Object.entries(GRADE_SCALES).filter(([, s]) => s.custom)
      .map(([id, s]) => ({ id, label: s.label, grades: { ...s.grades } }));
  },

  usage: (id, semesters) => semesters.filter(s => s.scale === id).length,

  _persist() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.listCustom())); }
    catch (err) { console.warn('Could not save custom scales', err); }
  },

  /** Call once at startup, before restoring the selected scale. */
  loadCustom() {
    try {
      const list = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      for (const d of Array.isArray(list) ? list : []) {
        const v = this.validate(d, { requireId: true });
        if (v.ok && !GRADE_SCALES[v.clean.id]) this.register(v.clean);
      }
    } catch (err) { console.warn('Could not load custom scales', err); }
    return this.listCustom();
  },

  /** Create (no id) or edit (existing custom id). Grades are locked once a saved semester uses the scale. */
  save(def, semesters = []) {
    if (def?.id && GRADE_SCALES[def.id] && !GRADE_SCALES[def.id].custom) {
      return { ok: false, error: 'Built-in scales cannot be changed' };
    }
    const v = this.validate(def);
    if (!v.ok) return v;
    const c = v.clean;
    const existing = GRADE_SCALES[c.id];
    if (existing && !existing.custom) return { ok: false, error: 'Built-in scales cannot be changed' };

    if (existing) {
      const used = this.usage(c.id, semesters);
      const norm = g => JSON.stringify(Object.entries(g).sort((a, b) => a[0].localeCompare(b[0])));
      if (used > 0 && norm(existing.grades) !== norm(c.grades)) {
        return { ok: false, error: `Used by ${used} saved semester${used !== 1 ? 's' : ''}. Rename it, or duplicate it to change grades or points.` };
      }
    } else if (this.listCustom().length >= this.MAX_CUSTOM) {
      return { ok: false, error: `You can keep up to ${this.MAX_CUSTOM} custom scales` };
    }
    this.register(c);
    this._persist();
    return { ok: true, id: c.id };
  },

  remove(id, semesters = []) {
    if (!this.isCustom(id)) return { ok: false, error: 'Only custom scales can be deleted' };
    const used = this.usage(id, semesters);
    if (used > 0) return { ok: false, error: `Used by ${used} saved semester${used !== 1 ? 's' : ''}. Delete those first.` };
    delete GRADE_SCALES[id];
    delete CLASSIFICATIONS[id];
    this._persist();
    return { ok: true };
  },

  /** Register definitions from a backup file; skips invalid ones, existing ids and anything over the cap. */
  importDefs(defs) {
    let added = 0;
    for (const d of Array.isArray(defs) ? defs : []) {
      const v = this.validate(d, { requireId: true });
      if (!v.ok || GRADE_SCALES[v.clean.id] || this.listCustom().length >= this.MAX_CUSTOM) continue;
      this.register(v.clean);
      added++;
    }
    if (added) this._persist();
    return added;
  },

  /** After switching scale: keep grades that exist, map A-/B+ to A/B, clear the rest. */
  reconcileGrades(courses, scale) {
    const table = GRADE_SCALES[scale]?.grades ?? {};
    let cleared = 0, mapped = 0;
    const out = courses.map(c => {
      if (!c.grade || Object.hasOwn(table, c.grade)) return c;
      const base = c.grade.replace(/[+-]$/, '');
      if (base !== c.grade && Object.hasOwn(table, base)) { mapped++; return { ...c, grade: base }; }
      cleared++;
      return { ...c, grade: '' };
    });
    return { courses: out, cleared, mapped };
  },
};

Scales.registerBuiltIns();


/* ============================================================
   SHARE CARD MODULE — shareable result image (Jira #21)
   Paste into js/app.js after the Scales module.
   buildModel / fit / shareText / draw are pure (no DOM), so they are unit-tested.
   ============================================================ */

const ShareCard = {
  SIZE: 1080,
  COLORS: { top: '#0d2040', bottom: '#080c18', acc: '#34d399', text: '#e8edf7', mute: '#8895af', track: '#1c2a48', line: 'rgba(255,255,255,0.08)' },

  /**
   * Decide what the card shows.
   * @param {object} d    { hasData, gpa, scaleMax, scaleLabel, classLabel, totalUnits, cgpa, cgpaCount }
   * @param {object} opts { gpa, classification, cgpa, units, scale } — booleans the user chose
   */
  buildModel(d, opts, caption = '') {
    if (!d.hasData) return { empty: true, reason: 'Add at least one complete course (with units and a grade) first.' };

    let hero = null;
    const lines = [];
    if (opts.gpa) {
      hero = { kind: 'gpa', value: d.gpa.toFixed(2), suffix: `out of ${Number(d.scaleMax).toFixed(1)}`, pct: Math.min(d.gpa / d.scaleMax, 1) };
    }
    if (opts.classification && d.classLabel) lines.push({ label: 'Classification', value: d.classLabel });
    if (opts.cgpa && d.cgpaCount > 0)        lines.push({ label: 'Cumulative GPA', value: d.cgpa.toFixed(2) });
    if (opts.units)                          lines.push({ label: 'Total units', value: String(d.totalUnits) });
    if (opts.scale)                          lines.push({ label: 'Grading scale', value: d.scaleLabel });

    // No GPA ring? Promote the first chosen detail to the headline.
    if (!hero && lines.length) { const f = lines.shift(); hero = { kind: 'text', label: f.label, value: f.value }; }
    if (!hero) return { empty: true, reason: 'Choose at least one detail to include.' };

    return { empty: false, caption: String(caption || '').trim().slice(0, 40), hero, lines };
  },

  /** One-line text for the share sheet. */
  shareText(model) {
    if (model.empty) return '';
    const head = model.hero.kind === 'gpa' ? `GPA ${model.hero.value} ${model.hero.suffix}` : `${model.hero.label}: ${model.hero.value}`;
    return [head, ...model.lines.map(l => `${l.label}: ${l.value}`)].join(' · ') + ' — made with GPA Calculator Pro';
  },

  /** Shorten text with "…" until it fits maxWidth (uses the context's current font). */
  fit(ctx, text, maxWidth) {
    let t = String(text);
    if (ctx.measureText(t).width <= maxWidth) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
  },

  /** Draw the card onto any 2D context (canvas or test double). */
  draw(ctx, model) {
    const W = this.SIZE, H = this.SIZE, C = this.COLORS, cx = W / 2;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, C.top); grad.addColorStop(1, C.bottom);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';

    // brand
    ctx.textAlign = 'left'; ctx.fillStyle = C.acc;
    ctx.font = '700 40px Sora, sans-serif';
    ctx.fillText('GPA Pro', 72, 112);

    if (model.empty) {
      ctx.textAlign = 'center'; ctx.fillStyle = C.mute; ctx.font = '500 36px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(this.fit(ctx, model.reason, W - 160), cx, H / 2);
      return;
    }

    if (model.caption) {
      ctx.textAlign = 'center'; ctx.fillStyle = C.text; ctx.font = '600 46px Sora, sans-serif';
      ctx.fillText(this.fit(ctx, model.caption, W - 160), cx, 230);
    }

    // hero
    const cy = 455, hero = model.hero;
    if (hero.kind === 'gpa') {
      ctx.lineWidth = 28; ctx.lineCap = 'round';
      ctx.strokeStyle = C.track; ctx.beginPath(); ctx.arc(cx, cy, 190, 0, Math.PI * 2); ctx.stroke();
      if (hero.pct > 0) {
        ctx.strokeStyle = C.acc; ctx.beginPath();
        ctx.arc(cx, cy, 190, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hero.pct); ctx.stroke();
      }
      ctx.textAlign = 'center'; ctx.fillStyle = C.text; ctx.font = '800 118px Sora, sans-serif';
      ctx.fillText(hero.value, cx, cy + 36);
      ctx.fillStyle = C.mute; ctx.font = '500 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(hero.suffix, cx, cy + 92);
    } else {
      ctx.textAlign = 'center'; ctx.fillStyle = C.mute; ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(hero.label.toUpperCase(), cx, cy - 50);
      ctx.fillStyle = C.acc; ctx.font = '800 88px Sora, sans-serif';
      ctx.fillText(this.fit(ctx, hero.value, W - 160), cx, cy + 50);
    }

    // detail rows (max 4)
    let y = 735;
    for (const row of model.lines.slice(0, 4)) {
      ctx.fillStyle = C.line; ctx.fillRect(120, y - 52, W - 240, 2);
      ctx.textAlign = 'left'; ctx.fillStyle = C.mute; ctx.font = '500 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(row.label, 120, y);
      ctx.textAlign = 'right'; ctx.fillStyle = C.text; ctx.font = '700 38px Sora, sans-serif';
      ctx.fillText(this.fit(ctx, row.value, 520), W - 120, y);
      y += 78;
    }

    // footer
    ctx.textAlign = 'center'; ctx.fillStyle = C.mute; ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Made with GPA Calculator Pro', cx, H - 44);
  },
};

/* ============================================================
   9. UI MODULE
   ============================================================ */

const UI = {
  els: {},
  _toastTimer: null,

  toast(message, type = 'info') {
    try {
      const el = this.els.toast;
      if (!el) return;
      el.textContent = message;
      el.className = `toast show toast-${type}`;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        el.classList.remove('show');
      }, 3200);
    } catch (err) {
      console.error('Toast error:', err);
    }
  },

  populateScaleSelect() {
    const sel = this.els.gradingScale;
    sel.innerHTML = Object.entries(GRADE_SCALES).map(([id, s]) =>
      `<option value="${this._escape(id)}">${this._escape(s.custom ? s.label : s.label + ' Scale')}</option>`).join('');
    sel.value = GRADE_SCALES[State.scale] ? State.scale : '5.0';
  },
  /* ── COURSE ROWS ── */

  buildCourseRow(course, scale) {
    const row = document.createElement('div');
    row.className = 'course-row';
    row.dataset.id = course.id;
    row.setAttribute('role', 'listitem');
    row.setAttribute('tabindex', '-1');

    const gradeOptions = this._gradeOptions(scale, statusOf(course) ? `~${course.status}` : course.grade);

    row.innerHTML = `
      <div class="field-group">
        <input
          type="text"
          class="field-input course-title"
          placeholder="Course title *"
          value="${this._escape(course.title || '')}"
          maxlength="80"
          autocomplete="off"
          aria-label="Course title"
        />
        <span class="field-error" role="alert"></span>
      </div>

      <div class="field-group">
        <input
          type="text"
          class="field-input course-code"
          placeholder="Code (opt.)"
          value="${this._escape(course.code || '')}"
          maxlength="15"
          autocomplete="off"
          aria-label="Course code (optional)"
        />
      </div>

      <div class="field-group">
        <input
          type="number"
          class="field-input course-unit"
          placeholder="Units"
          value="${course.unit || ''}"
          min="0.5"
          max="50"
          step="0.5"
          aria-label="Credit units"
        />
        <span class="field-error" role="alert"></span>
      </div>

      <div class="field-group">
        <select class="field-input course-grade" aria-label="Grade">
          <option value="">Grade</option>
          ${gradeOptions}
        </select>
        <span class="field-error" role="alert"></span>
      </div>

      <div class="field-group bonus-group">
        <input
          type="number"
          class="field-input course-bonus"
          placeholder="+0"
          value="${this._escape(course.bonus || '')}"
          min="0"
          max="${MAX_BONUS}"
          step="0.5"
          aria-label="Honours bonus grade points (0 to ${MAX_BONUS})"
        />
        <span class="field-error" role="alert"></span>
      </div>

      <div class="gp-display" aria-label="Grade points for this course">
        <span class="gp-value">—</span>
        <span class="gp-label">GP</span>
      </div>

      <button
        class="remove-btn"
        data-action="remove"
        aria-label="Remove this course"
        title="Remove course (Delete key)"
      >✕</button>
    `;

    this._updateRowGP(row, course, scale);
    return row;
  },

  /** <option>s for the Grade dropdown: letter grades, then the statuses that stay out of GPA (value "~key"). */
  _gradeOptions(scale, selected) {
    const letters = GRADE_SCALES[scale].options
      .map(o => `<option value="${o.value}" ${selected === o.value ? 'selected' : ''}>${o.label}</option>`).join('');
    const statuses = Object.entries(STATUSES)
      .map(([k, v]) => `<option value="~${k}" ${selected === `~${k}` ? 'selected' : ''}>${v.label}</option>`).join('');
    return `${letters}<optgroup label="Not counted in GPA">${statuses}</optgroup>`;
  },

  _updateRowGP(row, course, scale) {
    try {
      const unit = parseFloat(course.unit);
      const gp = Calculator.effectiveGP(course, scale);
      const total = (unit > 0 && gp !== null) ? (unit * gp).toFixed(2) : null;
      const gpCell = row.querySelector('.gp-value');
      if (gpCell) {
        gpCell.textContent = statusOf(course) ? STATUSES[course.status].short : (total !== null ? total : '—');
        gpCell.style.color = total !== null ? 'var(--accent)' : 'var(--text-faint)';
      }
    } catch (err) {
      console.error('Update row GP error:', err);
    }
  },

  renderCourseList() {
    try {
      if (!State.weighted && State.courses.some(c => Calculator.bonusOf(c) > 0)) setWeighted(true);   // data carries a bonus: show the field (#9)
      const list = this.els.courseList;
      list.innerHTML = '';

      const fragment = document.createDocumentFragment();
      for (const course of State.courses) {
        fragment.appendChild(this.buildCourseRow(course, State.scale));
      }
      list.appendChild(fragment);

      const hasRows = State.courses.length > 0;
      this.els.emptyState.classList.toggle('hidden', hasRows);

      const n = State.courses.length;
      this.els.courseCount.textContent = `${n} course${n !== 1 ? 's' : ''}`;
    } catch (err) {
      console.error('Render course list error:', err);
    }
  },

  /* ── DASHBOARD UPDATE ── */

  updateDashboard() {
    try {
      const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
      const classInfo = Calculator.classify(result.gpa, State.scale);
      const scaleMax = GRADE_SCALES[State.scale].max;
      const hasData = result.validCount > 0;

      this.els.gpaDisplay.textContent = hasData ? result.gpa.toFixed(2) : '—';

      /* Ring animation */
      const pct = hasData ? Math.min(result.gpa / scaleMax, 1) : 0;
      const offset = RING_CIRCUMFERENCE - pct * RING_CIRCUMFERENCE;
      this.els.ringFill.style.strokeDashoffset = offset;

      this.els.totalUnits.textContent = result.totalUnits;
      const extra = Object.entries(result.otherUnits || {}).filter(([, n]) => n > 0)
        .map(([k, n]) => `${n} ${{ pass: 'P/F', audit: 'audit', withdrawn: 'withdrawn', inprogress: 'in progress' }[k]}`);
      const extraEl = document.getElementById('other-units');
      if (extraEl) { extraEl.textContent = extra.length ? `+ ${extra.join(' · ')} (not in GPA)` : ''; extraEl.classList.toggle('hidden', !extra.length); }
      this.els.totalPoints.textContent = result.totalPoints.toFixed(2);
      this.els.scaleLabel.textContent = `/ ${scaleMax}`;

      const badge = this.els.classificationBadge;
      const desc = this.els.classDesc;

      if (!hasData || !classInfo) {
        badge.textContent = 'No Data';
        badge.className = 'classification-badge no-data';
        desc.textContent = 'Add courses to see your classification';
      } else {
        badge.textContent = classInfo.label;
        badge.className = `classification-badge ${classInfo.cssClass}`;
        desc.textContent = classInfo.desc;
      }
      const note = document.getElementById('repeat-note');
      if (note) {
        const n = Calculator.repeatsIgnored(State.courses, State.scale, State.repeatRule);
        note.textContent = n ? `${n} repeated attempt${n !== 1 ? 's' : ''} not counted (retake rule: ${State.repeatRule === 'best' ? 'best only' : 'latest only'}).` : '';
      }
      // Update CGPA display
      CGPA.updateDisplay();
      WhatIf.refresh();
      Draft.schedule();                           // every State.courses change ends here (#5)
    } catch (err) {
      console.error('Dashboard update error:', err);
    }
  },

  refreshGradeSelects() {
    try {
      const selects = this.els.courseList.querySelectorAll('.course-grade');
      selects.forEach(select => {
        const current = select.value;
        select.innerHTML = `<option value="">Grade</option>` + this._gradeOptions(State.scale, current);
      });
    } catch (err) {
      console.error('Refresh grade selects error:', err);
    }
  },

  /* ── SEMESTER HISTORY ── */

  /** Show the controls only when there is something to sort, and keep the scale filter's options current. */
  syncHistoryControls(all) {
    const box = document.getElementById('history-controls');
    if (!box) return;
    if (all.length < 2) HistoryView.reset();
    box.classList.toggle('hidden', all.length < 2);

    const ids = [...new Set(all.map(s => s.scale))];
    if (HistoryView.scale !== 'all' && !ids.includes(HistoryView.scale)) HistoryView.scale = 'all';
    const sel = document.getElementById('history-filter-scale');
    sel.replaceChildren(...[['all', 'All scales'], ...ids.map(id => [id, GRADE_SCALES[id]?.label ?? id])].map(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; return o;
    }));
    sel.value = HistoryView.scale;
    sel.classList.toggle('hidden', ids.length < 2);
    document.getElementById('history-sort').value = HistoryView.sort;
    const q = document.getElementById('history-search');
    if (q.value !== HistoryView.query) q.value = HistoryView.query;
  },

  renderHistory() {
    try {
      const all = Storage.loadSemesters();
      const list = this.els.historyList;
      list.innerHTML = '';

      Trend.render();
      this.syncHistoryControls(all);
      const semesters = HistoryView.apply(all);

      const hasHistory = all.length > 0;
      this.els.historyEmpty.classList.toggle('hidden', hasHistory);
      document.getElementById('history-no-match')?.classList.toggle('hidden', !hasHistory || semesters.length > 0);
      this.els.historyCount.textContent = semesters.length === all.length
        ? `${all.length} saved`
        : `${semesters.length} of ${all.length} saved`;

      if (!hasHistory) return;

      const fragment = document.createDocumentFragment();

      for (const sem of semesters) {
        const classInfo = Calculator.classify(sem.gpa, sem.scale);
        const card = document.createElement('div');
        card.className = 'history-card';
        card.dataset.id = sem.id;
        card.setAttribute('role', 'listitem');

        const savedDate = new Date(sem.savedAt).toLocaleDateString('en-GB', {
          day: '2-digit', month: 'short', year: 'numeric',
        });

        card.innerHTML = `
          <div class="history-card-info">
            <div class="history-card-name" title="${this._escape(sem.name)}">${this._escape(sem.name)}</div>
            <div class="history-card-meta">
              ${sem.courses.length} courses · ${sem.totalUnits} units · ${this._escape(GRADE_SCALES[sem.scale]?.label ?? 'unknown')} scale · ${savedDate}
            </div>
            ${classInfo ? `<span class="history-badge">${classInfo.label}</span>` : ''}
          </div>
          <div class="history-card-gpa">${sem.gpa.toFixed(2)}</div>
          <div class="history-card-actions">
            <button class="btn btn-outline btn-sm" data-action="view"   data-id="${sem.id}" title="View details">View</button>
            <button class="btn btn-outline btn-sm" data-action="edit"   data-id="${sem.id}" title="Load into the calculator to edit">Edit</button>
            <button class="btn btn-ghost   btn-sm" data-action="rename" data-id="${sem.id}" title="Rename">✏️</button>
            <button class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${sem.id}" title="Delete">🗑️</button>
          </div>
        `;

        fragment.appendChild(card);
      }

      list.appendChild(fragment);
    } catch (err) {
      console.error('Render history error:', err);
    }
  },

  populatePlannerTargets() {
    const sel = document.getElementById('planner-class');
    if (!sel) return;
    sel.innerHTML = '<option value="">Custom GPA…</option>' +
      Planner.classTargets(State.scale).filter(t => t.min > 0)
        .map(t => `<option value="${t.min}">${this._escape(t.label)} (≥ ${t.min.toFixed(2)})</option>`).join('');
    const box = document.getElementById('planner-result');
    if (box) box.innerHTML = '';
  },

  renderPlanner(r, standing) {
    const box = document.getElementById('planner-result');
    if (!box) return;
    const max = GRADE_SCALES[State.scale].max;
    let html = '';

    if (r.status === 'invalid') {
      html = `<p class="planner-msg planner-bad">${this._escape(r.message)}</p>`;
    } else if (r.status === 'unreachable') {
      html = `<p class="planner-msg planner-bad"><strong>Not reachable this semester.</strong>
      Even the top grade in every planned course would only give a CGPA of
      <strong>${r.maxAchievable.toFixed(2)}</strong>, below your target of ${r.target.toFixed(2)}.
      Try a lower target, or spread the climb over more semesters.</p>`;
    } else if (r.status === 'secured') {
      html = `<p class="planner-msg planner-good"><strong>Already secured.</strong>
      Even if every planned course went badly, your CGPA would stay at ${r.minAchievable.toFixed(2)} or better,
      which meets your target of ${r.target.toFixed(2)}.</p>`;
    } else {
      const grades = Object.entries(GRADE_SCALES[State.scale].grades).sort((a, b) => a[1] - b[1]);
      const letter = (grades.find(([, v]) => v >= r.requiredAverage) || grades[grades.length - 1])[0];
      html = `<p class="planner-msg"><strong>You need an average grade value of ${r.requiredAverage.toFixed(2)} / ${max}</strong>
      (about a <strong>${letter}</strong>) across your ${r.plannedUnits} planned units to reach ${r.target.toFixed(2)}.
      Best possible: ${r.maxAchievable.toFixed(2)}.</p>` +
        r.combos.map(c => `
        <div class="planner-combo">
          <div class="planner-combo-head"><span>${this._escape(c.label)}</span><span>→ CGPA ${c.resultCGPA.toFixed(2)}</span></div>
          <div class="planner-chips">${c.assignments.map(a =>
          `<span class="planner-chip">${this._escape(a.title)} (${a.unit}u): <strong>${a.grade}</strong></span>`).join('')}</div>
        </div>`).join('');
    }

    if (standing && standing.fromInProgress) {
      html += `<p class="planner-note">Planning with your ${standing.fromInProgress} in-progress course${standing.fromInProgress !== 1 ? 's' : ''}.</p>`;
    }
    if (standing) {
      html += `<p class="planner-note">Based on ${standing.used} saved semester${standing.used !== 1 ? 's' : ''}
      (${standing.units} units${standing.cgpa !== null ? `, CGPA ${standing.cgpa.toFixed(2)}` : ''}).
      ${standing.ignored ? `${standing.ignored} saved on the other scale ${standing.ignored !== 1 ? 'were' : 'was'} ignored.` : ''}</p>`;
    }
    box.innerHTML = html;
  },
  /* ── VIEW MODAL ── */

  openViewModal(semesterId) {
    try {
      const semesters = Storage.loadSemesters();
      const sem = semesters.find(s => s.id === semesterId);
      if (!sem) return;

      const classInfo = Calculator.classify(sem.gpa, sem.scale);
      if (!GRADE_SCALES[sem.scale]) { this.toast('This semester uses a scale that is not installed', 'error'); return; }
      const scaleLabel = GRADE_SCALES[sem.scale].label;

      this.els.viewModalTitle.textContent = sem.name;

      const rows = sem.courses.map(c => {
        const unit = parseFloat(c.unit);
        const gp = Calculator.effectiveGP(c, sem.scale);
        const pts = (unit > 0 && gp !== null) ? (unit * gp).toFixed(2) : '—';
        const bonus = Calculator.bonusOf(c);
        return `
          <tr>
            <td>${this._escape(c.title || '—')}</td>
            <td>${this._escape(c.code || '—')}</td>
            <td>${this._escape(c.unit || '—')}</td>
            <td>${this._escape(statusOf(c) ? STATUSES[c.status].label : (c.grade || '—'))}${bonus && !statusOf(c) ? ` <small>(+${bonus})</small>` : ''}</td>
            <td>${gp !== null ? gp : '—'}</td>
            <td><strong>${pts}</strong></td>
          </tr>
        `;
      }).join('');

      this.els.viewModalBody.innerHTML = `
        <table>
          <thead>
            <tr>
              <th>Course Title</th><th>Code</th><th>Units</th>
              <th>Grade</th><th>GP/Unit</th><th>Total GP</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="view-modal-summary">
          <div class="view-modal-stat">
            <span class="view-modal-stat-label">GPA</span>
            <span class="view-modal-stat-value">${sem.gpa.toFixed(2)} / ${scaleLabel}</span>
          </div>
          <div class="view-modal-stat">
            <span class="view-modal-stat-label">Classification</span>
            <span class="view-modal-stat-value">${classInfo ? classInfo.label : '—'}</span>
          </div>
          <div class="view-modal-stat">
            <span class="view-modal-stat-label">Total Units</span>
            <span class="view-modal-stat-value">${sem.totalUnits}</span>
          </div>
          <div class="view-modal-stat">
            <span class="view-modal-stat-label">Grade Points</span>
            <span class="view-modal-stat-value">${sem.totalPoints.toFixed(2)}</span>
          </div>
        </div>
      `;

      this.els.viewModal.hidden = false;
      document.body.style.overflow = 'hidden';
    } catch (err) {
      console.error('Open view modal error:', err);
      this.toast('Failed to open semester details', 'error');
    }
  },

  closeViewModal() {
    this.els.viewModal.hidden = true;
    document.body.style.overflow = '';
  },

  /* ── SAVE MODAL ── */

  openSaveModal() {
    if (WhatIf.active) { this.toast('Leave what-if mode to save.', 'error'); return; }
    // When editing a saved semester, offer "Update" (default) or "Save as new" (#6)
    const editing = State.editingId ? Storage.loadSemesters().find(s => s.id === State.editingId) : null;
    document.getElementById('save-modal-title').textContent = editing ? '💾 Update Semester' : '💾 Save Semester';
    document.getElementById('save-modal-desc').textContent = editing
      ? `You are editing "${editing.name}". Update it, or save these courses as a new semester.`
      : 'Give this semester a name (e.g. "200L First Semester").';
    this.els.modalConfirm.textContent = editing ? 'Update' : 'Save';
    document.getElementById('modal-save-new').classList.toggle('hidden', !editing);
    this.els.semesterNameInput.value = editing ? editing.name : '';
    this.els.semesterNameError.textContent = '';
    this.els.saveModal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => this.els.semesterNameInput.focus(), 100);
  },

  closeSaveModal() {
    this.els.saveModal.hidden = true;
    document.body.style.overflow = '';
  },

  /* ── RENAME MODAL ── */

  openRenameModal(semesterId) {
    try {
      const semesters = Storage.loadSemesters();
      const sem = semesters.find(s => s.id === semesterId);
      if (!sem) return;

      this.els.renameModal.dataset.targetId = semesterId;
      this.els.renameInput.value = sem.name;
      this.els.renameError.textContent = '';
      this.els.renameModal.hidden = false;
      document.body.style.overflow = 'hidden';
      setTimeout(() => this.els.renameInput.focus(), 100);
    } catch (err) {
      console.error('Open rename modal error:', err);
    }
  },

  closeRenameModal() {
    this.els.renameModal.hidden = true;
    document.body.style.overflow = '';
  },

  /* ── THEME ── */

  applyTheme(theme) {
    try {
      document.documentElement.setAttribute('data-theme', theme);
      State.theme = theme;
      Storage.saveTheme(theme);
    } catch (err) {
      console.error('Apply theme error:', err);
    }
  },

  toggleTheme() {
    const next = State.theme === 'dark' ? 'light' : 'dark';
    this.applyTheme(next);
  },

  /* ── UTILITY ── */

  _escape(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },
};


/* ============================================================
   10. ENHANCED VALIDATION MODULE
   ============================================================ */

const Validate = {
  title(value) {
    if (!value.trim()) return 'Course title is required';
    if (value.trim().length < 2) return 'Title must be at least 2 characters';
    if (value.trim().length > 100) return 'Title must be under 100 characters';
    return '';
  },

  unit(value) {
    if (!value || value === '' || value === null) return 'Unit is required';
    const n = parseFloat(value);
    if (isNaN(n)) return 'Enter a valid number';
    if (n < 0) return 'Units cannot be negative';
    if (n > 50) return 'Units must be 50 or less';
    if (n === 0) return 'Units must be greater than 0';
    return '';
  },

  code(value) {
    if (!value || !value.trim()) return ''; // optional
    if (!/^[A-Za-z0-9\-\/]+$/.test(value)) {
      return 'Code can only contain letters, numbers, hyphens, and slashes';
    }
    if (value.length > 20) return 'Code is too long';
    return '';
  },

  grade(value) {
    if (!value) return 'Please select a grade';
    return '';
  },

  allCourses() {
    let allValid = true;
    const rows = document.querySelectorAll('.course-row');

    rows.forEach(row => {
      const titleInput = row.querySelector('.course-title');
      const unitInput = row.querySelector('.course-unit');
      const gradeInput = row.querySelector('.course-grade');

      const titleVal = titleInput.value;
      const unitVal = unitInput.value;
      const gradeVal = gradeInput.value;

      if (!titleVal && !unitVal && !gradeVal) return;

      const titleErr = this.title(titleVal);
      const unitErr = this.unit(unitVal);
      const gradeErr = this.grade(gradeVal);

      showFieldError(row.querySelector('.course-title + .field-error'), titleErr);
      showFieldError(row.querySelector('.course-unit  + .field-error'), unitErr);
      showFieldError(row.querySelector('.course-grade + .field-error'), gradeErr);

      if (titleErr || unitErr || gradeErr) allValid = false;
    });

    return allValid;
  },
};

function showFieldError(errorEl, message) {
  if (!errorEl) return;
  errorEl.textContent = message;
  const input = errorEl.previousElementSibling;
  if (input) {
    input.classList.toggle('error', !!message);
    A11y.markInvalid(input, errorEl, !!message);
  }
}

function clearRowErrors(row) {
  row.querySelectorAll('.field-error').forEach(el => el.textContent = '');
  row.querySelectorAll('.field-input').forEach(el => { el.classList.remove('error'); A11y.markInvalid(el, null, false); });
}


/* ============================================================
   11. STATE SYNC
   ============================================================ */

function syncStateFromDOM() {
  State.courses = [];
  const rows = document.querySelectorAll('.course-row');

  rows.forEach(row => {
    const g = row.querySelector('.course-grade')?.value ?? '';
    const status = g.startsWith('~') && Object.hasOwn(STATUSES, g.slice(1)) ? g.slice(1) : '';
    State.courses.push({
      id: row.dataset.id,
      title: row.querySelector('.course-title')?.value ?? '',
      code: row.querySelector('.course-code')?.value ?? '',
      unit: row.querySelector('.course-unit')?.value ?? '',
      grade: status ? '' : g,
      ...(status ? { status } : {}),
      ...(row.querySelector('.course-bonus')?.value ? { bonus: row.querySelector('.course-bonus').value } : {}),
    });
  });
}

function updateRowGP(row) {
  try {
    const unit = parseFloat(row.querySelector('.course-unit')?.value);
    const grade = row.querySelector('.course-grade')?.value;
    const gp = Calculator.effectiveGP({ grade, bonus: row.querySelector('.course-bonus')?.value }, State.scale);
    const total = (unit > 0 && gp !== null) ? (unit * gp).toFixed(2) : null;
    const cell = row.querySelector('.gp-value');
    if (cell) {
      const st = (grade || '').startsWith('~') ? grade.slice(1) : '';
      cell.textContent = STATUSES[st] ? STATUSES[st].short : (total !== null ? total : '—');
      cell.style.color = total !== null ? 'var(--accent)' : 'var(--text-faint)';
    }
  } catch (err) {
    console.error('Update row GP error:', err);
  }
}


/* ============================================================
   12. COURSE MANAGEMENT
   ============================================================ */
/** Switch scale: convert/clear grades that don't exist on the new scale, then redraw everything. */
function applyScale(scale, { silent = false } = {}) {
  try {
    if (!GRADE_SCALES[scale]) scale = '5.0';
    syncStateFromDOM();
    const r = Scales.reconcileGrades(State.courses, scale);
    State.courses = r.courses;
    State.scale = scale;
    Storage.saveScale(scale);
    UI.populateScaleSelect();
    UI.els.scaleLabel.textContent = `/ ${GRADE_SCALES[scale].max}`;
    UI.renderCourseList();                    // rebuilds rows: new grade options and fresh GP cells
    UI.updateDashboard();
    Trend.render();
    if (UI.populatePlannerTargets) UI.populatePlannerTargets();
    if (!silent) {
      const notes = [];
      if (r.mapped) notes.push(`${r.mapped} grade${r.mapped !== 1 ? 's' : ''} converted`);
      if (r.cleared) notes.push(`${r.cleared} cleared (not on this scale)`);
      UI.toast(`Switched to ${GRADE_SCALES[scale].label}` + (notes.length ? ` — ${notes.join(', ')}` : ''), 'info');
    }
  } catch (err) {
    console.error('Scale change error:', err);
    UI.toast('Could not switch scale', 'error');
  }
}
const CardUI = {
  KEY: 'gpapro_card_opts',
  opts: { gpa: true, classification: true, cgpa: true, units: false, scale: true },
  model: null,

  init() {
    const $ = id => document.getElementById(id);
    this.els = { modal: $('card-modal'), canvas: $('card-canvas'), caption: $('card-caption'), msg: $('card-msg'),
                 download: $('card-download'), share: $('card-share'), open: $('share-btn'), close: $('card-close') };
    const e = this.els;

    try { Object.assign(this.opts, JSON.parse(localStorage.getItem(this.KEY) || '{}')); } catch { /* use defaults */ }
    e.modal.querySelectorAll('[data-opt]').forEach(box => {
      box.checked = !!this.opts[box.dataset.opt];
      box.addEventListener('change', () => {
        this.opts[box.dataset.opt] = box.checked;
        try { localStorage.setItem(this.KEY, JSON.stringify(this.opts)); } catch { /* ignore */ }
        this.render();
      });
    });

    e.open.addEventListener('click', () => this.open());
    e.close.addEventListener('click', () => this.close());
    e.modal.addEventListener('click', ev => { if (ev.target === e.modal) this.close(); });
    e.modal.addEventListener('keydown', ev => { if (ev.key === 'Escape') this.close(); });
    e.caption.addEventListener('input', () => this.render());
    e.download.addEventListener('click', () => this.download());
    e.share.addEventListener('click', () => this.share());

    // Native share sheet needs file sharing support (mobile browsers, some desktop ones, HTTPS only)
    const probe = typeof File === 'function' ? new File([''], 'x.png', { type: 'image/png' }) : null;
    this.canShare = !!(navigator.share && navigator.canShare && probe && navigator.canShare({ files: [probe] }));
    if (!this.canShare) { e.share.disabled = true; e.share.title = 'Sharing is not supported in this browser. Use Download.'; }
  },

  open() {
    this.els.modal.hidden = false;
    document.body.style.overflow = 'hidden';
    this.render();
  },

  close() { this.els.modal.hidden = true; document.body.style.overflow = ''; },

  async render() {
    syncStateFromDOM();
    const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
    const info   = Calculator.classify(result.gpa, State.scale);
    const cg     = CGPA.calculate();
    const scale  = GRADE_SCALES[State.scale];

    this.model = ShareCard.buildModel({
      hasData: result.validCount > 0, gpa: result.gpa, scaleMax: scale.max, scaleLabel: scale.label,
      classLabel: info ? info.label : '', totalUnits: result.totalUnits, cgpa: cg.cgpa, cgpaCount: cg.count,
    }, this.opts, this.els.caption.value);

    this.els.msg.textContent = this.model.empty ? this.model.reason : '';
    this.els.download.disabled = this.model.empty;
    this.els.share.disabled = this.model.empty || !this.canShare;

    try { await Promise.all([document.fonts.load('800 100px Sora'), document.fonts.load('500 30px "Plus Jakarta Sans"')]); } catch { /* fall back to system fonts */ }
    ShareCard.draw(this.els.canvas.getContext('2d'), this.model);
  },

  toBlob() { return new Promise(res => this.els.canvas.toBlob(res, 'image/png')); },

  async download() {
    try {
      const blob = await this.toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gpa-pro-result-${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      UI.toast('Image downloaded!', 'success');
    } catch (err) {
      console.error('Card download failed:', err);
      UI.toast('Could not create the image', 'error');
    }
  },

  async share() {
    try {
      const blob = await this.toBlob();
      const file = new File([blob], 'gpa-pro-result.png', { type: 'image/png' });
      await navigator.share({ files: [file], title: 'My GPA result', text: ShareCard.shareText(this.model) });
    } catch (err) {
      if (err.name !== 'AbortError') {                         // AbortError = the user closed the share sheet
        console.error('Card share failed:', err);
        UI.toast('Sharing failed. Try Download instead.', 'error');
      }
    }
  },
};

const ScaleEditor = {
  els: null, editingId: null,

  init() {
    const $ = id => document.getElementById(id);
    this.els = {
      modal: $('scale-modal'), name: $('scale-name'), preset: $('scale-preset'), rows: $('scale-rows'),
      err: $('scale-error'), add: $('scale-add-row'), save: $('scale-save'), cancel: $('scale-cancel'),
      del: $('scale-delete'), dup: $('scale-duplicate'), open: $('scale-manage'), desc: $('scale-modal-desc')
    };
    const e = this.els;
    e.open.addEventListener('click', () => this.open());
    e.cancel.addEventListener('click', () => this.close());
    e.modal.addEventListener('click', ev => { if (ev.target === e.modal) this.close(); });
    e.modal.addEventListener('keydown', ev => { if (ev.key === 'Escape') this.close(); });
    e.add.addEventListener('click', () => this.addRow('', ''));
    e.preset.addEventListener('change', () => { if (GRADE_SCALES[e.preset.value]) this.fill(GRADE_SCALES[e.preset.value].grades); });
    e.rows.addEventListener('click', ev => { const b = ev.target.closest('[data-remove]'); if (b) b.closest('.scale-row').remove(); });
    e.save.addEventListener('click', () => this.save());
    e.del.addEventListener('click', () => this.remove());
    e.dup.addEventListener('click', () => this.duplicate());
  },

  open() {
    const e = this.els, cur = State.scale, editing = Scales.isCustom(cur);
    const used = editing ? Scales.usage(cur, Storage.loadSemesters()) : 0;
    this.editingId = editing ? cur : null;
    e.err.textContent = '';
    e.preset.innerHTML = '<option value="">Start from…</option>' + Object.entries(GRADE_SCALES)
      .map(([id, s]) => `<option value="${UI._escape(id)}">${UI._escape(s.label)}</option>`).join('');
    e.preset.value = editing ? '' : cur;
    e.preset.disabled = editing;
    e.name.value = editing ? GRADE_SCALES[cur].label : '';
    this.fill(GRADE_SCALES[cur].grades);
    e.desc.textContent = !editing ? 'Pick a starting point, then set each grade and what it is worth.'
      : used ? `Used by ${used} saved semester${used !== 1 ? 's' : ''}: you can rename it, but grades and points are locked. Use Duplicate for an editable copy.`
        : 'Edit this scale. Changes apply to every course using it.';
    e.rows.querySelectorAll('input').forEach(i => { i.disabled = used > 0; });
    e.add.disabled = used > 0;
    e.del.hidden = e.dup.hidden = !editing;
    e.modal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => e.name.focus(), 50);
  },

  close() { this.els.modal.hidden = true; document.body.style.overflow = ''; },

  fill(grades) {
    this.els.rows.innerHTML = '';
    Object.entries(grades).sort((a, b) => b[1] - a[1]).forEach(([g, p]) => this.addRow(g, p));
  },

  addRow(g, p) {
    const row = document.createElement('div');
    row.className = 'scale-row';
    row.innerHTML = `
      <input class="modal-input" data-g maxlength="4" placeholder="Grade" value="${UI._escape(g)}" aria-label="Grade label" />
      <input class="modal-input" data-p type="number" step="0.01" min="0" max="20" placeholder="Points" value="${UI._escape(p)}" aria-label="Grade points" />
      <button type="button" class="remove-btn" data-remove aria-label="Remove grade">✕</button>`;
    this.els.rows.appendChild(row);
  },

  read() {
    const grades = {};
    let dupe = null;
    this.els.rows.querySelectorAll('.scale-row').forEach(r => {
      const g = r.querySelector('[data-g]').value.trim().toUpperCase();
      const p = r.querySelector('[data-p]').value;
      if (!g && p === '') return;                            // ignore blank rows
      if (Object.hasOwn(grades, g)) dupe = g;
      grades[g] = p === '' ? NaN : Number(p);
    });
    return { dupe, def: { id: this.editingId || undefined, label: this.els.name.value, grades } };
  },

  save() {
    const e = this.els, { def, dupe } = this.read();
    if (dupe) { e.err.textContent = `Grade "${dupe}" appears twice`; return; }
    const res = Scales.save(def, Storage.loadSemesters());
    if (!res.ok) { e.err.textContent = res.error; return; }
    this.close();
    applyScale(res.id, { silent: true });
    UI.toast('Scale saved', 'success');
  },

  duplicate() {
    const { def } = this.read();
    const res = Scales.save({ label: (def.label + ' copy').slice(0, 24), grades: def.grades }, Storage.loadSemesters());
    if (!res.ok) { this.els.err.textContent = res.error; return; }
    applyScale(res.id, { silent: true });
    this.open();                                             // reopen on the editable copy
  },

  remove() {
    const name = GRADE_SCALES[this.editingId]?.label;
    if (!confirm(`Delete the scale "${name}"?`)) return;
    const res = Scales.remove(this.editingId, Storage.loadSemesters());
    if (!res.ok) { this.els.err.textContent = res.error; return; }
    this.close();
    applyScale('5.0', { silent: true });
    UI.toast(`"${name}" deleted`, 'info');
  },
};

function addCourse() {
  try {
    UndoManager.saveState();

    const course = {
      id: State.nextId(),
      title: '',
      code: '',
      unit: '',
      grade: '',
    };

    State.courses.push(course);
    const row = UI.buildCourseRow(course, State.scale);
    UI.els.courseList.appendChild(row);

    UI.els.emptyState.classList.add('hidden');

    const n = State.courses.length;
    UI.els.courseCount.textContent = `${n} course${n !== 1 ? 's' : ''}`;

    setTimeout(() => row.querySelector('.course-title')?.focus(), 50);

    UI.updateDashboard();
    UI.populatePlannerTargets();
  } catch (err) {
    console.error('Add course error:', err);
    UI.toast('Failed to add course', 'error');
  }
}

function removeCourse(courseId) {
  try {
    UndoManager.saveState();

    const row = UI.els.courseList.querySelector(`[data-id="${courseId}"]`);
    if (!row) return;

    row.style.transition = 'opacity 0.2s, transform 0.2s';
    row.style.opacity = '0';
    row.style.transform = 'translateX(20px)';

    setTimeout(() => {
      row.remove();
      syncStateFromDOM();
      UI.updateDashboard();
      UI.populatePlannerTargets();
      const n = State.courses.length;
      UI.els.courseCount.textContent = `${n} course${n !== 1 ? 's' : ''}`;
      UI.els.emptyState.classList.toggle('hidden', n > 0);
    }, 200);
  } catch (err) {
    console.error('Remove course error:', err);
    UI.toast('Failed to remove course', 'error');
  }
}

function resetSemester() {
  try {
    if (State.courses.length === 0) {
      UI.toast('Nothing to reset.', 'info');
      return;
    }

    UndoManager.saveState();

    document.querySelectorAll('.course-row').forEach((row, i) => {
      setTimeout(() => {
        row.style.transition = 'opacity 0.15s, transform 0.15s';
        row.style.opacity = '0';
        row.style.transform = 'translateY(-6px)';
      }, i * 30);
    });

    setTimeout(() => {
      State.courses = [];
      endEditing();
      UI.els.courseList.innerHTML = '';
      UI.els.emptyState.classList.remove('hidden');
      UI.els.courseCount.textContent = '0 courses';
      UI.updateDashboard();
      UI.populatePlannerTargets();
      UI.els.draftBanner?.classList.add('hidden');
      UI.toast('Semester reset.', 'info');
    }, State.courses.length * 30 + 200);
  } catch (err) {
    console.error('Reset semester error:', err);
    UI.toast('Failed to reset semester', 'error');
  }
}


/* ── Edit a saved semester (#6) ── */

function setEditBanner(name) {
  const banner = document.getElementById('edit-banner');
  if (!banner) return;
  banner.classList.toggle('hidden', !name);
  const text = document.getElementById('edit-banner-text');
  if (text) text.textContent = name ? `Editing "${name}" — Save will update it (or save as new).` : '';
}

function endEditing() {
  State.editingId = null;
  setEditBanner(null);
  Draft.schedule();                    // the draft no longer points at a saved semester
}

/** Load a saved semester into the calculator. Saving then updates that entry. */
function editSemester(id) {
  try {
    const sem = Storage.loadSemesters().find(s => s.id === id);
    if (!sem) return;
    if (!GRADE_SCALES[sem.scale]) {
      UI.toast('This semester uses a grading scale that no longer exists, so it cannot be edited.', 'error');
      return;
    }
    syncStateFromDOM();
    const hasWork = State.courses.some(c => c.title || c.code || c.unit || c.grade || statusOf(c));
    if (hasWork && !confirm(`Replace the courses in the calculator with "${sem.name}"?`)) return;

    UndoManager.saveState();
    State.scale = sem.scale;
    State.courses = (sem.courses || []).map(c => ({
      id: State.nextId(),
      title: c.title || '', code: c.code || '', unit: c.unit || '', grade: c.grade || '',
    }));
    State.editingId = sem.id;
    Storage.saveScale(State.scale);
    UI.populateScaleSelect();
    UI.els.scaleLabel.textContent = `/ ${GRADE_SCALES[State.scale].max}`;
    UI.renderCourseList();
    UI.updateDashboard();
    UI.populatePlannerTargets();
    setEditBanner(sem.name);
    document.querySelector('.calculator-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    UI.toast(`Editing "${sem.name}"`, 'info');
  } catch (err) {
    console.error('Edit semester error:', err);
    UI.toast('Could not open this semester for editing', 'error');
  }
}

/** Throw away the restored draft and start empty. Undoable (Ctrl+Z). (#5) */
function discardDraft() {
  try {
    UndoManager.saveState();
    State.courses = [];
    UI.renderCourseList();
    UI.updateDashboard();
    UI.populatePlannerTargets();
    UI.els.draftBanner?.classList.add('hidden');
    Draft.clear();
    UI.toast('Draft discarded. Ctrl+Z to undo.', 'info');
  } catch (err) {
    console.error('Discard draft error:', err);
    UI.toast('Could not discard the draft', 'error');
  }
}


/* ── Honours bonus toggle (#9) ── */

/** Show or hide the per-course bonus field. Hiding it never silently changes GPA: see the toggle handler. */
function setWeighted(on) {
  State.weighted = !!on;
  try { localStorage.setItem(WEIGHTED_KEY, State.weighted ? '1' : '0'); } catch { /* storage may be unavailable */ }
  document.getElementById('course-list')?.classList.toggle('weighted', State.weighted);
  document.querySelector('.course-table-head')?.classList.toggle('weighted', State.weighted);
  const cb = document.getElementById('weighted-toggle');
  if (cb) cb.checked = State.weighted;
}

function onWeightedToggle(checked) {
  if (checked) { setWeighted(true); return; }
  syncStateFromDOM();
  if (State.courses.some(c => Calculator.bonusOf(c) > 0)) {
    UndoManager.saveState();                                    // bonuses are removed, so make it undoable
    State.courses = State.courses.map(({ bonus, ...rest }) => rest);
    setWeighted(false);
    UI.renderCourseList();
    UI.updateDashboard();
    UI.toast('Bonus points removed. Ctrl+Z to undo.', 'info');
  } else {
    setWeighted(false);
  }
}


/* ============================================================
   13. SAVE SEMESTER FLOW
   ============================================================ */

function confirmSave(asNew = false) {
  try {
    const name = UI.els.semesterNameInput.value.trim();
    const errEl = UI.els.semesterNameError;

    if (!name) {
      errEl.textContent = 'Please enter a semester name';
      UI.els.semesterNameInput.classList.add('error');
      UI.els.semesterNameInput.focus();
      return;
    }

    if (name.length > 60) {
      errEl.textContent = 'Semester name must be under 60 characters';
      UI.els.semesterNameInput.focus();
      return;
    }

    const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
    if (result.validCount === 0) {
      UI.closeSaveModal();
      UI.toast('Add at least one complete course before saving.', 'error');
      return;
    }

    let updated = null;
    if (State.editingId && !asNew) {
      updated = Storage.updateSemester(State.editingId, name, State.courses, result, State.scale);
      if (!updated) UI.toast('The semester you were editing no longer exists, so it was saved as a new one.', 'info');
    }
    if (!updated) Storage.addSemester(name, State.courses, result, State.scale);
    if (!updated || asNew) endEditing();            // new entry: stop treating the old one as "being edited"
    UI.closeSaveModal();
    UI.renderHistory();
    CGPA.updateDisplay();                           // CGPA and trend recalculate from storage
    UI.toast(updated ? `"${name}" updated!` : `"${name}" saved!`, 'success');

  } catch (err) {
    console.error('Confirm save error:', err);
    UI.toast('Failed to save semester', 'error');
  }
}


/* ============================================================
   14. KEYBOARD SHORTCUTS & EVENT WIRING
   ============================================================ */

function wireEvents() {
  try {
    const els = UI.els;

    /* ── Add Course ── */
    els.addCourseBtn.addEventListener('click', addCourse);

    /* ── Reset ── */
    els.resetBtn.addEventListener('click', resetSemester);
    els.undoBtn?.addEventListener('click', () => UndoManager.undo());
    els.redoBtn?.addEventListener('click', () => UndoManager.redo());
    els.discardDraftBtn?.addEventListener('click', discardDraft);
    document.getElementById('whatif-btn')?.addEventListener('click', () => WhatIf.active ? WhatIf.exit(false) : WhatIf.enter());
    document.getElementById('whatif-revert')?.addEventListener('click', () => WhatIf.exit(false));
    document.getElementById('whatif-keep')?.addEventListener('click', () => WhatIf.exit(true));

    /* ── Save Semester ── */
    els.saveBtn.addEventListener('click', () => {
      if (State.courses.length === 0) {
        UI.toast('Add courses before saving.', 'error');
        return;
      }
      UI.openSaveModal();
    });

    /* ── Target planner (#18) ── */
    const plannerClass = document.getElementById('planner-class');
    const plannerTarget = document.getElementById('planner-target');
    plannerClass.addEventListener('change', () => { plannerTarget.disabled = !!plannerClass.value; });
    document.getElementById('planner-run').addEventListener('click', () => {
      syncStateFromDOM();
      const standing = Planner.standing(Storage.loadSemesters(), State.scale);
      // In-progress courses are the plan when there are any (#8); otherwise every course with units
      // except those the status keeps out of GPA, as before.
      const withUnits = State.courses.filter(c => parseFloat(c.unit) > 0);
      const inProgress = withUnits.filter(c => statusOf(c) === 'inprogress');
      const planned = inProgress.length ? inProgress : withUnits.filter(c => !statusOf(c));
      const courses = planned.map(c => ({ title: (c.title || '').trim() || 'Untitled course', unit: parseFloat(c.unit) }));
      const target = plannerClass.value ? parseFloat(plannerClass.value) : parseFloat(plannerTarget.value);
      UI.renderPlanner(Planner.plan({ units: standing.units, points: standing.points, courses, target, scale: State.scale }), { ...standing, fromInProgress: inProgress.length });
    });

    /* ── Backup / Restore (#15) ── */
    let pendingBackup = null;
    const $ = id => document.getElementById(id);
    const closeRestore = () => { $('restore-modal').hidden = true; document.body.style.overflow = ''; pendingBackup = null; };

    $('transcript-csv-btn')?.addEventListener('click', () => Export.transcriptCSV());
    $('transcript-pdf-btn')?.addEventListener('click', () => Export.transcriptPDF());
    $('backup-btn').addEventListener('click', () => {
      if (Storage.loadSemesters().length === 0) return UI.toast('No saved semesters to back up.', 'info');
      const stamp = new Date().toISOString().slice(0, 10);
      Export._downloadFile(Storage.buildBackup(), `gpapro-backup-${stamp}.json`, 'application/json');
      UI.toast('Backup downloaded!', 'success');
    });

    $('restore-btn').addEventListener('click', () => $('restore-file').click());

    $('restore-file').addEventListener('change', async e => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const { semesters, skipped } = Storage.parseBackup(text);          // validate before asking
        if (semesters.length === 0) return UI.toast('That backup has no usable semesters.', 'error');
        pendingBackup = text;
        $('restore-summary').textContent =
          `Found ${semesters.length} semester${semesters.length !== 1 ? 's' : ''}` +
          (skipped ? ` (${skipped} unreadable, will be skipped)` : '') + '. How should they be restored?';
        $('restore-modal').hidden = false;
        document.body.style.overflow = 'hidden';
      } catch (err) {
        UI.toast(`Restore failed: ${err.message}`, 'error');
      }
    });

    $('restore-cancel').addEventListener('click', closeRestore);

    $('restore-confirm').addEventListener('click', () => {
      try {
        const mode = document.querySelector('input[name="restore-mode"]:checked').value;
        if (mode === 'replace' && !confirm('Replace your entire saved history? This cannot be undone.')) return;
        const r = Storage.restoreBackup(pendingBackup, mode);
        closeRestore();
        UI.populateScaleSelect()
        UI.renderHistory();
        CGPA.updateDisplay();
        UI.toast(mode === 'replace'
          ? `Restored ${r.added} semester${r.added !== 1 ? 's' : ''}.`
          : `Added ${r.added}, skipped ${r.duplicates} already present.`, 'success');
      } catch (err) {
        UI.toast(`Restore failed: ${err.message}`, 'error');
      }
    });
    /* ── Modal buttons ── */
    els.modalConfirm.addEventListener('click', () => confirmSave(false));
    document.getElementById('modal-save-new')?.addEventListener('click', () => confirmSave(true));
    document.getElementById('stop-edit-btn')?.addEventListener('click', endEditing);
    els.modalCancel.addEventListener('click', () => UI.closeSaveModal());

    els.semesterNameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') confirmSave(false);
      if (e.key === 'Escape') UI.closeSaveModal();
    });

    /* ── Rename Modal ── */
    els.renameConfirm.addEventListener('click', () => {
      try {
        const id = els.renameModal.dataset.targetId;
        const newName = els.renameInput.value.trim();
        const errEl = els.renameError;

        if (!newName) {
          errEl.textContent = 'Please enter a name';
          return;
        }
        if (newName.length > 60) {
          errEl.textContent = 'Name must be under 60 characters';
          return;
        }

        Storage.renameSemester(id, newName);
        UI.closeRenameModal();
        UI.renderHistory();
        UI.toast('Semester renamed.', 'success');
      } catch (err) {
        console.error('Rename semester error:', err);
        UI.toast('Failed to rename semester', 'error');
      }
    });

    els.renameCancel.addEventListener('click', () => UI.closeRenameModal());

    els.renameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') els.renameConfirm.click();
      if (e.key === 'Escape') UI.closeRenameModal();
    });

    /* ── View Modal ── */
    els.viewModalClose.addEventListener('click', () => UI.closeViewModal());

    /* ── Close modals on overlay click ── */
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', e => {
        if (e.target === overlay) {
          UI.closeSaveModal();
          UI.closeViewModal();
          UI.closeRenameModal();
        }
      });
    });

    /* ── Grading Scale ── */
    els.gradingScale.addEventListener('change', () => applyScale(els.gradingScale.value));

    const repeatSel = document.getElementById('repeat-rule');
    repeatSel.value = State.repeatRule;
    repeatSel.addEventListener('change', () => {
      State.repeatRule = repeatSel.value;
      Storage.saveRepeatRule(State.repeatRule);
      UI.updateDashboard();
      Trend.render();
      UI.toast({ all: 'Counting every attempt', latest: 'Retakes: latest attempt only', best: 'Retakes: best attempt only' }[State.repeatRule], 'info');
    });

    /* ── Honours bonus toggle (#9) ── */
    document.getElementById('weighted-toggle')?.addEventListener('change', e => onWeightedToggle(e.target.checked));

    Scan.init();

    /* ── Privacy notice (#17) ── */
    const privacyModal = document.getElementById('privacy-modal');
    document.getElementById('privacy-btn')?.addEventListener('click', () => { privacyModal.hidden = false; });
    document.getElementById('privacy-close')?.addEventListener('click', () => { privacyModal.hidden = true; });
    privacyModal?.addEventListener('click', e => { if (e.target === privacyModal) privacyModal.hidden = true; });

    /* ── Theme Toggle ── */
    els.themeToggle.addEventListener('click', () => UI.toggleTheme());

    /* ── Export CSV ── */
    els.exportCSVBtn.addEventListener('click', () => {
      try {
        syncStateFromDOM();
        const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
        Export.toCSV(State.courses, result, State.scale);
      } catch (err) {
        console.error('CSV export error:', err);
        UI.toast('CSV export failed', 'error');
      }
    });

    /* ── Export PDF ── */
    els.exportPDFBtn.addEventListener('click', () => {
      try {
        syncStateFromDOM();
        const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
        Export.toPDF(State.courses, result, State.scale);
      } catch (err) {
        console.error('PDF export error:', err);
        UI.toast('PDF export failed', 'error');
      }
    });

    /* ── Import CSV/JSON ── */
    const importBtn = document.getElementById('import-btn');
    const importFile = document.getElementById('import-file');

    if (importBtn && importFile) {
      importBtn.addEventListener('click', () => importFile.click());
      importFile.addEventListener('change', (e) => {
        if (e.target.files[0]) {
          Import.handleImport(e.target.files[0]);
          e.target.value = '';
        }
      });
    }

    /* ── History search / sort / filter (#14) ── */
    document.getElementById('history-search')?.addEventListener('input', e => { HistoryView.query = e.target.value; UI.renderHistory(); });
    document.getElementById('history-sort')?.addEventListener('change', e => { HistoryView.sort = e.target.value; UI.renderHistory(); });
    document.getElementById('history-filter-scale')?.addEventListener('change', e => { HistoryView.scale = e.target.value; UI.renderHistory(); });

    /* ── Clear History ── */
    els.clearHistoryBtn.addEventListener('click', () => {
      try {
        const sems = Storage.loadSemesters();
        if (sems.length === 0) {
          UI.toast('History is already empty.', 'info');
          return;
        }
        if (confirm(`Delete all ${sems.length} saved semester(s)?`)) {
          Storage.saveSemesters([]);
          endEditing();
          UI.renderHistory();
          CGPA.updateDisplay();
          UI.toast('History cleared.', 'success');
        }
      } catch (err) {
        console.error('Clear history error:', err);
      }
    });

    /* ── EVENT DELEGATION: Course inputs (real-time calc) ── */
    els.courseList.addEventListener('input', e => {
      try {
        const target = e.target;
        const row = target.closest('.course-row');
        if (!row) return;

        const errEl = target.nextElementSibling;
        if (errEl?.classList.contains('field-error')) {
          errEl.textContent = '';
          target.classList.remove('error');
          A11y.markInvalid(target, errEl, false);
        }

        if (target.classList.contains('course-bonus') && target.value !== '') {
          const b = parseFloat(target.value);
          if (isNaN(b) || b < 0 || b > MAX_BONUS) showFieldError(target.nextElementSibling, `0 to ${MAX_BONUS}`);
        }

        if (target.classList.contains('course-unit')) {
          const err = Validate.unit(target.value);
          if (err) {
            showFieldError(target.nextElementSibling, err);
          }
        }

        syncStateFromDOM();
        updateRowGP(row);
        UI.updateDashboard();
      } catch (err) {
        console.error('Input event error:', err);
      }
    });

    /* ── EVENT DELEGATION: Remove button ── */
    els.courseList.addEventListener('click', e => {
      try {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;

        if (btn.dataset.action === 'remove') {
          const row = btn.closest('.course-row');
          if (row) removeCourse(row.dataset.id);
        }
      } catch (err) {
        console.error('Course list click error:', err);
      }
    });

    /* ── EVENT DELEGATION: History buttons ── */
    els.historyList.addEventListener('click', e => {
      try {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;

        const id = btn.dataset.id;

        if (btn.dataset.action === 'view') {
          UI.openViewModal(id);
        } else if (btn.dataset.action === 'edit') {
          editSemester(id);
        } else if (btn.dataset.action === 'rename') {
          UI.openRenameModal(id);
        } else if (btn.dataset.action === 'delete') {
          const sems = Storage.loadSemesters();
          const target = sems.find(s => s.id === id);
          if (target && confirm(`Delete "${target.name}"?`)) {
            Storage.deleteSemester(id);
            if (State.editingId === id) endEditing();
            UI.renderHistory();
            CGPA.updateDisplay();
            UI.toast(`"${target.name}" deleted.`, 'info');
          }
        }
      } catch (err) {
        console.error('History click error:', err);
      }
    });

    /* ── KEYBOARD SHORTCUTS ── */
    document.addEventListener('keydown', e => {
      try {
        // Escape closes modals
        if (e.key === 'Escape') {
          UI.closeSaveModal();
          UI.closeViewModal();
          UI.closeRenameModal();
          return;
        }

        // Only process shortcuts if no modal is open and not typing in input
        const isModalOpen = !UI.els.saveModal.hidden || !UI.els.viewModal.hidden || !UI.els.renameModal.hidden;
        const isInputFocused = document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA';

        if (isModalOpen || isInputFocused) return;

        // Ctrl/Cmd + N = Add course
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
          e.preventDefault();
          addCourse();
        }

        // Ctrl/Cmd + S = Save semester
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
          e.preventDefault();
          if (State.courses.length > 0) {
            UI.openSaveModal();
          } else {
            UI.toast('Add courses before saving.', 'error');
          }
        }

        // Ctrl/Cmd + E = Export CSV
        if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
          e.preventDefault();
          syncStateFromDOM();
          const result = Calculator.calculate(State.courses, State.scale, State.repeatRule);
          Export.toCSV(State.courses, result, State.scale);
        }

        // Ctrl/Cmd + Z = Undo; Ctrl/Cmd + Shift + Z (or Ctrl + Y) = Redo
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          UndoManager.undo();
        } else if ((e.ctrlKey || e.metaKey) && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
          e.preventDefault();
          UndoManager.redo();
        }

        // Ctrl/Cmd + R = Reset semester
        if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
          e.preventDefault();
          resetSemester();
        }
      } catch (err) {
        console.error('Keyboard shortcut error:', err);
      }
    });
  } catch (err) {
    console.error('Wire events error:', err);
  }

}


/* ============================================================
   15. GLOBAL ERROR HANDLERS
   ============================================================ */

/* Flush a pending draft autosave when the page is hidden or closed (#5) */
window.addEventListener('pagehide', () => Draft.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') Draft.flush();
});

window.addEventListener('error', (event) => {
  console.error('Global error caught:', event.error);
  UI.toast('An unexpected error occurred. Your data is safe.', 'error');
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  UI.toast('A processing error occurred. Please try again.', 'error');
});


/* ============================================================
   16. APP INITIALIZATION
   ============================================================ */


/* ============================================================
   A11Y. Keyboard and screen-reader support (#11)
   ============================================================ */
const A11y = {
  _seq: 0,
  FOCUSABLE: 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',

  /** Flag an input as invalid and point it at its message (or undo that). */
  markInvalid(input, errorEl, invalid) {
    if (!input?.setAttribute) return;
    if (invalid) {
      if (errorEl && !errorEl.id) errorEl.id = `err-${++this._seq}`;
      input.setAttribute('aria-invalid', 'true');
      if (errorEl?.id) input.setAttribute('aria-describedby', errorEl.id);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  },

  /** Where Tab / Shift+Tab should land inside a trapped dialog. Returns the element to focus, or null to let the browser decide. */
  nextFocus(items, active, shift) {
    if (!items.length) return null;
    const first = items[0], last = items[items.length - 1];
    const i = items.indexOf(active);
    if (i === -1) return shift ? last : first;          // focus escaped the dialog
    if (shift && active === first) return last;
    if (!shift && active === last) return first;
    return null;
  },

  _visible(el) { return !el.hidden && !(el.closest && el.closest('[hidden]')) && (el.offsetParent !== null || el === document.activeElement); },
  _focusables(modal) { return [...modal.querySelectorAll(this.FOCUSABLE)].filter(el => this._visible(el)); },
  _openModal() { return [...document.querySelectorAll('.modal-overlay')].filter(m => !m.hidden).pop() || null; },

  _opened(modal) {
    modal._returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    setTimeout(() => {
      if (modal.hidden || modal.contains(document.activeElement)) return;     // the opener already focused a field
      const items = this._focusables(modal);
      (items.find(el => el.matches('input, select, textarea')) || items[0] || modal).focus?.();
    }, 150);
  },
  _closed(modal) {
    const back = modal._returnFocus;
    modal._returnFocus = null;
    if (back && document.contains(back) && !back.disabled) back.focus();
  },

  init() {
    document.querySelectorAll('.modal-overlay').forEach(m => {
      if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');
      if (typeof MutationObserver === 'undefined') return;
      let wasOpen = !m.hidden;
      new MutationObserver(() => {
        const open = !m.hidden;
        if (open === wasOpen) return;
        wasOpen = open;
        open ? this._opened(m) : this._closed(m);
      }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
    });

    document.addEventListener('keydown', e => {
      const modal = this._openModal();
      if (!modal) return;
      if (e.key === 'Tab') {
        const next = this.nextFocus(this._focusables(modal), document.activeElement, e.shiftKey);
        if (next) { e.preventDefault(); next.focus(); }
      } else if (e.key === 'Escape') {
        const cancel = modal.querySelector('.modal-actions .btn-ghost, [data-close], .modal-close');
        if (cancel) cancel.click(); else { modal.hidden = true; document.body.style.overflow = ''; }
      }
    });
  },
};

const App = {
  init() {
    try {
      try { A11y.init(); } catch (err) { console.warn('GPA Pro: a11y init failed', err); }

      /* ── Cache DOM elements ── */
      UI.els = {
        gradingScale: document.getElementById('grading-scale'),
        themeToggle: document.getElementById('theme-toggle'),

        gpaDisplay: document.getElementById('gpa-display'),
        ringFill: document.getElementById('ring-fill'),
        scaleLabel: document.getElementById('scale-label'),
        totalUnits: document.getElementById('total-units'),
        totalPoints: document.getElementById('total-points'),
        classificationBadge: document.getElementById('classification-badge'),
        classDesc: document.getElementById('class-desc'),

        addCourseBtn: document.getElementById('add-course-btn'),
        courseList: document.getElementById('course-list'),
        courseCount: document.getElementById('course-count'),
        emptyState: document.getElementById('empty-state'),
        resetBtn: document.getElementById('reset-btn'),
        saveBtn: document.getElementById('save-btn'),
        exportCSVBtn: document.getElementById('export-csv-btn'),
        exportPDFBtn: document.getElementById('export-pdf-btn'),

        saveModal: document.getElementById('save-modal'),
        semesterNameInput: document.getElementById('semester-name-input'),
        semesterNameError: document.getElementById('semester-name-error'),
        modalConfirm: document.getElementById('modal-confirm'),
        modalCancel: document.getElementById('modal-cancel'),

        viewModal: document.getElementById('view-modal'),
        viewModalTitle: document.getElementById('view-modal-title'),
        viewModalBody: document.getElementById('view-modal-body'),
        viewModalClose: document.getElementById('view-modal-close'),

        renameModal: document.getElementById('rename-modal'),
        renameInput: document.getElementById('rename-input'),
        renameError: document.getElementById('rename-error'),
        renameConfirm: document.getElementById('rename-confirm'),
        renameCancel: document.getElementById('rename-cancel'),

        historyList: document.getElementById('history-list'),
        historyEmpty: document.getElementById('history-empty'),
        historyCount: document.getElementById('history-count'),
        clearHistoryBtn: document.getElementById('clear-history-btn'),

        undoBtn: document.getElementById('undo-btn'),
        redoBtn: document.getElementById('redo-btn'),
        draftBanner: document.getElementById('draft-banner'),
        discardDraftBtn: document.getElementById('discard-draft-btn'),

        toast: document.getElementById('toast'),
      };

      /* ── Restore preferences ── */
      Scales.loadCustom();                                        // must run before reading the saved scale
      State.repeatRule = Storage.loadRepeatRule();
      const savedTheme = Storage.loadTheme();
      let savedScale = Storage.loadScale();
      if (!GRADE_SCALES[savedScale]) savedScale = '5.0';          // saved scale may have been deleted

      UI.applyTheme(savedTheme);
      State.scale = savedScale;
      UI.populateScaleSelect();
      UI.els.scaleLabel.textContent = `/ ${GRADE_SCALES[savedScale].max}`;
      UI.els.ringFill.style.strokeDasharray = RING_CIRCUMFERENCE;
      UI.els.ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE;
      UI.els.ringFill.style.transition = 'stroke-dashoffset 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)';
      UI.els.ringFill.style.willChange = 'stroke-dashoffset';
      /* ── Wire events ── */
      wireEvents();
      ScaleEditor.init();
      CardUI.init();
      UI.populatePlannerTargets();

      try { setWeighted(localStorage.getItem(WEIGHTED_KEY) === '1'); } catch { /* ignore */ }
      /* ── Initialize: restore the unsaved draft (#5), else start with one blank row ── */
      const restored = Draft.restore();
      if (restored) {
        Storage.saveScale(State.scale);
        UI.populateScaleSelect();
        UI.els.scaleLabel.textContent = `/ ${GRADE_SCALES[State.scale].max}`;
        UI.renderCourseList();
        UI.updateDashboard();
        UI.populatePlannerTargets();
      } else {
        addCourse();
      }
      UI.els.draftBanner?.classList.toggle('hidden', !restored);
      if (restored && State.editingId) {
        setEditBanner(Storage.loadSemesters().find(x => x.id === State.editingId)?.name);
      }
      Draft.arm();
      UI.renderHistory();
      CGPA.updateDisplay();
      UndoManager.updateButtons();

      console.log('✅ GPA Calculator Pro enhanced edition initialised.');
      UI.toast(restored ? 'Restored your unsaved semester.' : 'Ready to calculate! Use Ctrl+N to add courses.', 'info');
    } catch (err) {
      console.error('App initialization failed:', err);
      UI.toast('Failed to initialize app', 'error');
    }
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
