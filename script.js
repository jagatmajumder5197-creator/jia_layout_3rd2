'use strict';
let SCALE_POSITION = 'none'; // Grading Scale: 'above' or 'below' the signatures
// শুধু এই ৩টা URL বদলাবেন
const BASE = 'https://script.google.com/macros/s/';
const TERM_URLS = [
  BASE + 'AKfycbyNApf1tq6L7JMKt37bp_XrRl6PHBrJFSraFzYpK2zHQgIfNmPeSVZACzKG5XfUQE2Pkg/exec', // 1st
  BASE + 'AKfycbyiDr4VgkHxsAOw-sOIE-soh471fH8tY8hZXPGHtVz6U2KAgglLog6wfviNgspOXCuE/exec', // 2nd
  BASE + 'AKfycbyOnxQqelRC93Xmx61AHsmX3XsB6u3qKK_LtY0miKigHQGwH2fz75Ho1hxy8YoYYsYWQQ/exec'  // 3rd
];
let oldTerms = [[], []];
let loadErrors = [];

let allStudents = [];

const subjects = [
  { name: 'BENGALI', fm: 'FMB', written: 'WTB', oral: 'OLB' },
  { name: 'ENGLISH', fm: 'FME', written: 'WTE', oral: 'OLE' },
  { name: 'MATHEMATICS', fm: 'FMM', written: 'WTM', oral: 'OLM' },
  { name: 'HINDI', fm: 'FMHN', written: 'WTHN', oral: 'OLHN' },
  { name: 'COMPUTER', fm: 'FMCM', written: 'WTCM', oral: 'OLCM' },
  { name: 'GK', fm: 'FMGK', written: 'WTGK', oral: 'OLGK' },
  { name: 'EVS', fm: 'FMEV', written: 'WTEV', oral: 'OLEV' },
  { name: 'LSC', fm: 'FMLSC', written: 'WTLSC', oral: 'OLLSC' },
  { name: 'PSC', fm: 'FMPSC', written: 'WTPSC', oral: 'OLPSC' },
  { name: 'BENG RHYM', fm: 'FMRYMB', written: 'WTRYMB', oral: 'OLRYMB' },
  { name: 'ENG RHYM', fm: 'FMRYME', written: 'WTRYME', oral: 'OLRYME' },
  { name: 'HISTORY', fm: 'FMHS', written: 'WTHS', oral: 'OLHS' },
  { name: 'GEOGRAPHY', fm: 'FMG', written: 'WTG', oral: 'OLG' }
];

const CLASS_ORDER = [
  'NUR_A', 'NUR_B', 'LKG_A', 'LKG_B', 'UKG_A', 'UKG_B',
  'I (A)', 'I (B)', 'II (Two)', 'III (Three)', 'IV (Four)',
  'V (Five)', 'VI (Six)', 'VII (Seven)', 'VIII (Eight)',
  'IX (Nine)', 'X (Ten)'
];

function classSortIndex(cls) {
  const idx = CLASS_ORDER.indexOf(cls);
  return idx === -1 ? CLASS_ORDER.length + 1 : idx;
}

function safeNum(val) {
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

async function fetchTerm(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url + '?t=' + Date.now(), { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const json = await response.json();
    const rows = Array.isArray(json) ? json : json.data || json.students || json.rows;
    if (!Array.isArray(rows)) throw new Error(json.error || 'Invalid JSON Data');
    return rows;
  } finally {
    clearTimeout(timeoutId);
  }
}

function getGrade(percent) {
  const p = Number(percent);
  if (p >= 90) return 'AA';
  if (p >= 80) return 'A+';
  if (p >= 60) return 'A';
  if (p >= 45) return 'B+';
  if (p >= 35) return 'B';
  if (p >= 25) return 'C';
  return 'D';
}

function getFmBreakdown(fm, writtenVal, studentClass, subject) {
  if (fm === 100) return { written: 90, oral: 10 };
  if (fm === 25) return { written: '', oral: 25 };

  if (fm === 50) {
    const gkClasses = ['NUR_A', 'NUR_B', 'LKG_A', 'LKG_B'];
    const isGk = (subject === 'GK');

    if (gkClasses.includes(studentClass) && isGk) {
      return { written: '', oral: 50 };
    }

    return { written: 45, oral: 5 };
  }

  return { written: fm, oral: 0 };
}

function calculateRank(cls, studentId) {
  const classStudents = allStudents
    .filter(s => String(s.CLASS) === String(cls))
    .map(s => {
      let total = 0;
      subjects.forEach(sub => {
        const fm = safeNum(s[sub.fm]);
        if (fm > 0) {
          total += safeNum(s[sub.written]) + safeNum(s[sub.oral]);
        }
      });
      return { id: s.I_D, totalMarks: total };
    })
    .sort((a, b) => b.totalMarks - a.totalMarks);

  let rank = 1;
  for (let i = 0; i < classStudents.length; i++) {
    if (i > 0 && classStudents[i].totalMarks < classStudents[i - 1].totalMarks) {
      rank = i + 1;
    }
    if (String(classStudents[i].id) === String(studentId)) return rank;
  }
  return '-';
}

function formatOrdinal(value) {
  const n = parseInt(value, 10);
  if (isNaN(n) || value === '' || value === '-') return value;

  const lastTwo = n % 100;
  const lastOne = n % 10;

  if (lastTwo >= 11 && lastTwo <= 13) return n + '<sup>th</sup>';
  if (lastOne === 1) return n + '<sup>st</sup>';
  if (lastOne === 2) return n + '<sup>nd</sup>';
  if (lastOne === 3) return n + '<sup>rd</sup>';
  return n + '<sup>th</sup>';
}

const clean = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// CLASS + ROLL দিয়ে মেলানো, না পেলে I_D; নাম আলাদা হলে নেওয়া হবে না
function findOld(list, student) {
  const sameClass = list.filter(s => clean(s.CLASS) === clean(student.CLASS));
  const found = sameClass.find(s => safeNum(s.ROLL) === safeNum(student.ROLL)) ||
    sameClass.find(s => clean(s.I_D) && clean(s.I_D) === clean(student.I_D));
  return found && clean(found.STUDENTS_NAME) === clean(student.STUDENTS_NAME) ? found : null;
}

function termData(record) {
  const rows = {};
  let fm = 0, obt = 0, entered = false;
  subjects.forEach(sub => {
    const full = record ? safeNum(record[sub.fm]) : 0;
    if (full <= 0) return;
    const w = record[sub.written], o = record[sub.oral];
    const has = [w, o].some(v => String(v ?? '').trim() !== '');
    const total = safeNum(w) + safeNum(o);
    rows[sub.name] = { w: safeNum(w) || '-', o: safeNum(o) || '-', total: has ? total : '-' };
    fm += full;
    obt += total;
    entered = entered || has;
  });
  return { rows, fm, obt, entered };
}


const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => (b > 0 ? (a / b * 100).toFixed(2) + '%' : '-');

function build(student) {
  const terms = [findOld(oldTerms[0], student), findOld(oldTerms[1], student), student].map(termData);
  const names = subjects.map(s => s.name).filter(n => terms.some(t => t.rows[n]));
  const rows = subjects.filter(s => safeNum(student[s.fm]) > 0).map(s => {
    const fm = safeNum(student[s.fm]), split = getFmBreakdown(fm, student[s.written], student.CLASS, s.name);
    const w = safeNum(student[s.written]), o = safeNum(student[s.oral]);
    return { name: s.name, fm, fw: split.written || '-', fo: split.oral || '-', w: w || '-', o: o || '-', total: w + o, pc: Math.round((w + o) / fm * 100) + '%', grade: getGrade((w + o) / fm * 100) };
  });
  const third = terms[2], done = terms.filter(t => t.entered);
  const overall = { entered: done.length > 0, fm: done.reduce((a, t) => a + t.fm, 0), obt: done.reduce((a, t) => a + t.obt, 0) };
  return {
    terms, names, rows, third, overall,
    missing: ['1st', '2nd', '3rd'].filter((x, i) => !terms[i].entered),
    result: rows.some(r => r.grade === 'D') ? 'SUPPL.' : 'Pass',
    grade: third.fm ? getGrade(third.obt / third.fm * 100) : '-',
    rank: formatOrdinal(calculateRank(student.CLASS, student.I_D)),
    art: esc(student.ART || student.Art || 'A+'),
    info: [["Student's Name", student.STUDENTS_NAME], ["Guardian's Name", student.FATHERS_NAME], ['Class & Section', student.CLASS], ['Roll Number', student.ROLL]]
  };
}

const row = (cells, tag = 'td') => `<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const annualRows = d => ['1st', '2nd', '3rd', 'Overall'].map((label, i) => {
  const t = i < 3 ? d.terms[i] : d.overall;
  return row(t.entered ? [label, t.fm, t.obt, pct(t.obt, t.fm)] : [label, '-', '-', '-']);
}).join('');

const studentsOf = cls => allStudents.filter(s => String(s.CLASS) === cls).sort((a, b) => safeNum(a.ROLL) - safeNum(b.ROLL));

function fillStudents(first) {
  $('studentSelect').innerHTML = `<option value="">${first}</option>` +
    studentsOf($('classSelect').value).map(s => `<option value="${esc(s.I_D)}">${esc(s.ROLL)}. ${esc(s.STUDENTS_NAME)}</option>`).join('');
}

async function start() {
  const res = await Promise.allSettled(TERM_URLS.map(fetchTerm));
  const failed = res.map((r, i) => (r.status === 'rejected' ? ['1st', '2nd', '3rd'][i] : '')).filter(Boolean);
  $('status').textContent = failed.length ? 'Could not load ' + failed.join(', ') + ' Term data. Please refresh the page.' : '';
  if (res[2].status === 'rejected') return;
  oldTerms = [res[0].value || [], res[1].value || []];
  allStudents = res[2].value;
  const order = c => { const i = CLASS_ORDER.indexOf(c); return i < 0 ? 99 : i; };
  const classes = [...new Set(allStudents.map(s => String(s.CLASS || '')).filter(Boolean))].sort((a, b) => order(a) - order(b));
  $('classSelect').innerHTML = '<option value="">Select Class</option>' + classes.map(c => `<option>${esc(c)}</option>`).join('');
  document.querySelectorAll('select, .controls button').forEach(e => { e.disabled = false; });
}

const SIGNS = { NUR_A: 'nura', NUR_B: 'nurb', LKG_A: 'lkga', LKG_B: 'lkgb', UKG_A: 'ukga', UKG_B: 'ukgb', 'I (A)': 'ia', 'I (B)': 'ib', 'II (Two)': 'iia', 'III (Three)': 'iiia', 'IV (Four)': 'iva', 'V (Five)': 'va', 'VI (Six)': 'via', 'VII (Seven)': 'viia', 'VIII (Eight)': 'viiia', 'IX (Nine)': 'jagatinfras', 'X (Ten)': 'jagatinfras' };

function page(s) {
  const d = build(s);
  const nth = ['1<sup>St</sup>', '2<sup>Nd</sup>', '3<sup>Rd</sup>'];
  const v = x => `<span class="v">${x}</span>`;
  const term = i => `<div><h3 class="term">${nth[i]} Summative Evaluation</h3><table class="small">
    <tr><th rowspan="2">Subject</th><th colspan="3">Obt. Marks</th></tr>${row(['Written', 'Oral', 'Total'], 'th')}
    ${d.names.map(n => { const r = d.terms[i].rows[n] || { w: '-', o: '-', total: '-' }; return row([n, r.w, r.o, v(r.total)]); }).join('')}</table></div>`;
  const sign = (file, label) => `<div>${file ? `<img src="Images/${file}.png" alt="">` : '<i></i>'}<span>${label}</span></div>`;
  return `<section class="page"><div class="frame">
    <img class="bg" src="Images/bg.png" alt="">
    <header><img src="Images/logo.png" alt=""><div><h1>SHRIPUR KINDERGARTEN SCHOOL</h1>
      <p>${nth[2]} Summative Evaluation &amp; Annual Report - 2026</p><b>PROGRESS REPORT</b></div><img src="Images/qr.png" alt=""></header>
    <table class="info">${[[['Name', d.info[0][1]], ['Class', d.info[2][1]]], [['Guardian', d.info[1][1]], ['Roll', d.info[3][1]]]].map(pair => `<tr>${pair.map(([l, x]) => `<th>${l}</th><td>${v(esc(x))}</td>`).join('')}</tr>`).join('')}</table>
    <h2>🏆 Assessment of Academic Areas 🏆</h2>
    <h3 class="term">${nth[2]} Summative Evaluation</h3>
    <table class="main"><tr><th rowspan="2">Compulsory<br>Subject</th><th colspan="3">Full Marks</th><th colspan="5" class="split">Obt. Marks</th></tr>
      <tr>${['Written', 'Oral', 'Total', 'Written', 'Oral', 'Total', '%', 'Grade'].map((h, i) => `<th${i === 3 ? ' class="split"' : ''}>${h}</th>`).join('')}</tr>
      ${d.rows.map(r => `<tr><td>${r.name}</td><td>${r.fw}</td><td>${r.fo}</td><td>${r.fm}</td><td class="split">${v(r.w)}</td>${[r.o, r.total, r.pc, r.grade].map(x => `<td>${v(x)}</td>`).join('')}</tr>`).join('')}</table>
    <table class="sum">${row(['Art', 'FM', 'Obt. Marks', '%', 'Result', 'Grade', 'Rank'], 'th')}
      ${row([d.art.replace('+', '<sup>+</sup>'), d.third.fm, d.third.obt, pct(d.third.obt, d.third.fm), d.result, d.grade, d.rank].map(v))}</table>
    <div class="pair">${term(0)}${term(1)}</div>
    <h3 class="term">Annual Progress Report - 2026</h3>
    <div class="annual-grid">${[nth[0] + ' Summative', nth[1] + ' Summative', nth[2] + ' Summative', 'Overall'].map((label, i) => {
      const t = i < 3 ? d.terms[i] : d.overall;
      return `<table class="card card${i}"><tr><th colspan="3">${label}</th></tr>${row(['Full Marks', 'Obt. Marks', '%'], 'th')}
        ${row(t.entered ? [t.fm, t.obt, pct(t.obt, t.fm)] : ['-', '-', '-'])}</table>`;
    }).join('')}</div>
    <div class="verified">✅ Verified by- SHRIPUR KINDERGARTEN SCHOOL</div>
    <div class="foot ${SCALE_POSITION}"><table class="scale">${row(['Grade', 'AA', 'A+', 'A', 'B+', 'B', 'C', 'D'], 'th')}${row(['Range', '90-100', '80-89', '60-79', '45-59', '35-44', '25-34', 'Below 25'])}</table><div class="signs">${sign(SIGNS[s.CLASS], 'Class Teacher')}${sign('jagatinfras', 'Jagat Infrastructure &amp; Algorithm')}${sign('principal', 'Principal')}</div></div>
  </div></section>`;
}

// screen-এর মাপে ছোট করা (print-এ প্রভাব নেই)
const fit = () => {
  const r = $('result');
  r.style.zoom = 0.1;
  r.style.zoom = Math.min(1, (document.documentElement.clientWidth - 8) / 794);
};
window.addEventListener('resize', fit);

function draw(list) {
  const r = $('result');
  r.style.zoom = 1;
  r.innerHTML = list.map(page).join('');
  r.querySelectorAll('.frame').forEach(f => f.offsetHeight);
  return document.fonts.ready.then(() => {
    r.querySelectorAll('.frame').forEach(f => {
      for (const c of ['tight', 'tighter']) if (f.scrollHeight > f.clientHeight + 1) f.classList.add(c);
    });
    fit();
  });
}
window.addEventListener('beforeprint', () => { $('result').style.zoom = 1; });
window.addEventListener('afterprint', fit);

let shown = [];
$('classSelect').onchange = () => { fillStudents('All Students'); shown = []; $('result').innerHTML = ''; $('printBtn').hidden = true; };
$('scaleSelect').onchange = () => { SCALE_POSITION = $('scaleSelect').value; if (shown.length) draw(shown); };

$('viewBtn').onclick = () => {
  const cls = $('classSelect').value, id = $('studentSelect').value;
  shown = studentsOf(cls).filter(s => !id || String(s.I_D) === id);
  if (!shown.length) { $('status').textContent = 'Please select a class.'; return; }
  const incomplete = shown.map(s => [s, build(s).missing]).filter(x => x[1].length);
  $('status').textContent = `${shown.length} marksheet(s) ready.` + (incomplete.length
    ? ' Marks missing: ' + incomplete.map(([s, m]) => `Roll ${s.ROLL} (${m.join(', ')})`).join('; ') : '');
  document.title = `Result_${cls}${id ? '_Roll' + shown[0].ROLL : '_All'}`;
  draw(shown).then(() => { $('printBtn').hidden = false; });
};

$('printBtn').onclick = async () => {
  await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  window.print();
};

start();
