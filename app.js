/* ═══════════════════════════════════════════
   MADRASA HABIT TRACKER — app.js
   Frontend: Communicates with Express backend
═══════════════════════════════════════════ */

const API = 'http://localhost:3000/api';

// ── Habit Definitions ─────────────────────────────────────
const HABITS = [
  { id: "fajr",     name: "Fajr Prayer",      emoji: "🌅", pts: 10 },
  { id: "dhuhr",    name: "Dhuhr Prayer",      emoji: "☀️",  pts: 10 },
  { id: "asr",      name: "Asr Prayer",        emoji: "🌤️", pts: 10 },
  { id: "maghrib",  name: "Maghrib Prayer",    emoji: "🌇", pts: 10 },
  { id: "isha",     name: "Isha Prayer",       emoji: "🌙", pts: 10 },
  { id: "quran",    name: "Quran Reading",     emoji: "📖", pts: 15 },
  { id: "homework", name: "Homework Done",     emoji: "📚", pts: 10 },
  { id: "adab",     name: "Good Manners",      emoji: "🤝", pts: 8  },
  { id: "dhikr",    name: "Morning Dhikr",     emoji: "📿", pts: 7  },
  { id: "sleep",    name: "Early Sleep",       emoji: "😴", pts: 5  },
];

// ── State ─────────────────────────────────────────────────
let currentStudent = null;
let selectedStars  = 0;
let selectedLoginStudent = null;
let allStudents = [];
let photoMap = {};  // { studentName: '/photos/filename.jpg' }

// ── Init ──────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  await loadStudents();
  await loadPhotos();

  // Auto-restore session
  const saved = localStorage.getItem('mht_current');
  if (saved) {
    currentStudent = saved;
    launchApp();
  }
});

async function loadStudents() {
  try {
    const res = await fetch(`${API}/students`);
    allStudents = await res.json();
  } catch (e) {
    console.error('Cannot reach server:', e);
    showToast('⚠ Cannot connect to server. Start server.js first!');
    allStudents = [];
  }
  populateStudentDropdown();
}

async function loadPhotos() {
  try {
    const res = await fetch(`${API}/photos`);
    photoMap = await res.json();
  } catch (e) { photoMap = {}; }
  // Re-render login list with photos
  populateStudentDropdown();
}

// Returns HTML for a student avatar — photo or colored initials fallback
function avatarHtml(name, size) {
  const sz = size || 40;
  if (photoMap[name]) {
    return `<img src="${photoMap[name]}" alt="${name}" class="avatar-img" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;" />`;
  }
  return `<div class="lb-avatar" style="background:${avatarColor(name)};width:${sz}px;height:${sz}px;font-size:${Math.round(sz*0.38)}px">${initials(name)}</div>`;
}

// Upload a photo for a student
async function uploadStudentPhoto(studentName, file) {
  const formData = new FormData();
  formData.append('student', studentName);
  formData.append('photo', file);
  try {
    const res = await fetch(`${API}/photo/upload`, { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      showToast('📸 Photo uploaded!');
      await loadPhotos();
      return true;
    }
  } catch (e) { showToast('⚠ Upload failed'); console.error(e); }
  return false;
}

function populateStudentDropdown() {
  const box = document.getElementById('student-scroll-box');
  if (!box) return;
  box.innerHTML = '';
  allStudents.forEach(name => {
    const opt = document.createElement('div');
    opt.className = 'student-option';
    // Photo or initials
    const photoUrl = photoMap[name];
    if (photoUrl) {
      opt.innerHTML = `<img src="${photoUrl}" class="login-avatar-img" /> <span>${name}</span>`;
    } else {
      const color = avatarColor(name);
      opt.innerHTML = `<span class="login-avatar-circle" style="background:${color}">${initials(name)}</span> <span>${name}</span>`;
    }
    opt.onclick = () => {
      document.querySelectorAll('.student-option').forEach(el => el.classList.remove('selected'));
      opt.classList.add('selected');
      selectedLoginStudent = name;
    };
    box.appendChild(opt);
  });
}

// ── Login / Logout ─────────────────────────────────────────
function doLogin() {
  if (!selectedLoginStudent) { showToast("Please select your name from the list!"); return; }
  currentStudent = selectedLoginStudent;
  localStorage.setItem('mht_current', currentStudent);
  launchApp();
}

function doLogout() {
  localStorage.removeItem('mht_current');
  currentStudent = null;
  selectedLoginStudent = null;
  document.querySelectorAll('.student-option').forEach(el => el.classList.remove('selected'));
  document.getElementById('page-login').classList.add('active');
  document.getElementById('page-app').classList.remove('active');
  showToast("Logged out. See you soon!");
}

async function launchApp() {
  document.getElementById('page-login').classList.remove('active');
  document.getElementById('page-app').classList.add('active');
  // Nav user with photo
  const navUser = document.getElementById('nav-student-name');
  if (photoMap[currentStudent]) {
    navUser.innerHTML = `<img src="${photoMap[currentStudent]}" class="nav-avatar-img" /> ${currentStudent}`;
  } else {
    navUser.textContent = currentStudent;
  }
  document.getElementById('greeting-student').textContent = currentStudent.split(' ')[0];
  renderGreetingDate();
  await renderHabits();
  await renderHomeLeaderboard();
  await renderQuranPage();
  showTab('home');
}

// ── Date ─────────────────────────────────────────────────
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function renderGreetingDate() {
  const el = document.getElementById('greeting-date');
  const d = new Date();
  el.textContent = d.toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
}

// ── Tabs ─────────────────────────────────────────────────
function showTab(tab) {
  ['home', 'quran', 'leaderboard'].forEach(t => {
    document.getElementById(`tab-content-${t}`).classList.toggle('active', t === tab);
    document.getElementById(`tab-${t}`).classList.toggle('active', t === tab);
  });
  if (tab === 'leaderboard') renderFullLeaderboard();
  if (tab === 'quran') renderQuranPage();
}

// ── Habits ────────────────────────────────────────────────
async function renderHabits() {
  const grid = document.getElementById('habits-grid');
  const today = todayKey();

  let log = {};
  try {
    const res = await fetch(`${API}/habits?student=${encodeURIComponent(currentStudent)}&date=${today}`);
    log = await res.json();
  } catch (e) { console.error(e); }

  grid.innerHTML = '';
  let done = 0, total = 0, earnedPts = 0, totalPts = 0;

  HABITS.forEach(h => {
    const isDone = !!log[h.id];
    if (isDone) { done++; earnedPts += h.pts; }
    total++;
    totalPts += h.pts;

    const card = document.createElement('div');
    card.className = 'habit-card' + (isDone ? ' done' : '');
    card.id = `habit-${h.id}`;
    card.innerHTML = `
      <div class="habit-check">${isDone ? '✓' : ''}</div>
      <div class="habit-emoji">${h.emoji}</div>
      <div class="habit-info">
        <div class="habit-name">${h.name}</div>
        <div class="habit-pts">+${h.pts} pts</div>
      </div>
    `;
    card.onclick = () => toggleHabit(h.id);
    grid.appendChild(card);
  });

  document.getElementById('today-score').textContent = earnedPts;
  document.getElementById('today-max').textContent   = `/ ${totalPts} pts`;
  document.getElementById('habit-progress-badge').textContent = `${done} / ${total} done`;
}

async function toggleHabit(habitId) {
  const today = todayKey();
  try {
    const res = await fetch(`${API}/habits/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ student: currentStudent, date: today, habit_id: habitId })
    });
    const result = await res.json();
    const h = HABITS.find(x => x.id === habitId);
    showToast(result.done ? `✓ ${h.name} — +${h.pts} pts` : `${h.name} unchecked`);
  } catch (e) {
    showToast('⚠ Server error');
    console.error(e);
  }
  await renderHabits();
  await renderHomeLeaderboard();
}

// ── Leaderboard ───────────────────────────────────────────
async function getLeaderboard() {
  let habitRows = [];
  let quranRows = [];
  try {
    const hRes = await fetch(`${API}/habits/all`);
    habitRows = await hRes.json();
    const qRes = await fetch(`${API}/quran/all`);
    quranRows = await qRes.json();
  } catch (e) { console.error(e); }

  const ptsMap = {};
  allStudents.forEach(s => { ptsMap[s] = 0; });

  habitRows.forEach(r => {
    const h = HABITS.find(x => x.id === r.habit_id);
    if (h) ptsMap[r.student] = (ptsMap[r.student] || 0) + h.pts;
  });

  quranRows.forEach(r => {
    ptsMap[r.student] = (ptsMap[r.student] || 0) + r.stars * 5;
  });

  return Object.entries(ptsMap)
    .map(([name, pts]) => ({ name, pts }))
    .sort((a, b) => b.pts - a.pts);
}

const AVATAR_COLORS = [
  '#1B6B4A','#2d6a8a','#8a3d6a','#6a4a8a','#8a6a1B',
  '#3d6a1B','#6a1B3d','#1B3d6a','#6a3d1B','#1B6a6a'
];

function avatarColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function initials(name) {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

async function renderHomeLeaderboard() {
  const lb   = (await getLeaderboard()).slice(0, 5);
  const max  = lb[0]?.pts || 1;
  const cont = document.getElementById('home-leaderboard');
  cont.innerHTML = lb.map((s, i) => `
    <div class="lb-row fade-in">
      <div class="lb-rank">${['🥇','🥈','🥉','4','5'][i]}</div>
      ${avatarHtml(s.name, 40)}
      <div class="lb-name">${s.name}</div>
      <div class="lb-bar-wrap"><div class="lb-bar" style="width:${Math.round((s.pts/max)*100)}%"></div></div>
      <div class="lb-pts">${s.pts} pts</div>
    </div>
  `).join('');
}

async function renderFullLeaderboard() {
  const lb  = await getLeaderboard();
  const max = lb[0]?.pts || 1;

  // Podium
  const podium = document.getElementById('podium');
  const top3   = lb.slice(0, 3);
  const order  = [top3[1], top3[0], top3[2]];
  const classes = ['podium-2nd', 'podium-1st', 'podium-3rd'];
  const medals  = ['🥈','🥇','🥉'];
  podium.innerHTML = order.map((s, i) => {
    if (!s) return '';
    const photoSrc = photoMap[s.name];
    const avatarEl = photoSrc
      ? `<img src="${photoSrc}" class="podium-avatar" style="object-fit:cover" />`
      : `<div class="podium-avatar" style="background:${avatarColor(s.name)}">${initials(s.name)}</div>`;
    return `
      <div class="podium-col ${classes[i]}">
        <div class="podium-crown">${medals[i]}</div>
        ${avatarEl}
        <div class="podium-name">${s.name}</div>
        <div class="podium-pts">${s.pts} pts</div>
        <div class="podium-block"></div>
      </div>`;
  }).join('');

  // Full list from rank 4
  const full = document.getElementById('full-leaderboard');
  full.innerHTML = lb.slice(3).map((s, i) => `
    <div class="lb-row fade-in">
      <div class="lb-rank">${i + 4}</div>
      ${avatarHtml(s.name, 40)}
      <div class="lb-name">${s.name}</div>
      <div class="lb-bar-wrap"><div class="lb-bar" style="width:${Math.round((s.pts/max)*100)}%"></div></div>
      <div class="lb-pts">${s.pts} pts</div>
    </div>
  `).join('');
}

// ── Quran ─────────────────────────────────────────────────
function setStar(val) {
  selectedStars = val;
  document.querySelectorAll('.star').forEach(s => {
    s.classList.toggle('active', parseInt(s.dataset.val) <= val);
  });
}

async function logQuranReading() {
  const from  = document.getElementById('q-from').value.trim();
  const to    = document.getElementById('q-to').value.trim();
  const pages = parseInt(document.getElementById('q-pages').value) || 0;
  const juz   = parseInt(document.getElementById('q-juz').value)   || 0;

  if (!from || !selectedStars) {
    showToast("Please fill From Surah and select stars");
    return;
  }

  try {
    await fetch(`${API}/quran`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        student: currentStudent,
        date: todayKey(),
        from_surah: from,
        to_surah: to,
        pages, juz,
        stars: selectedStars
      })
    });
    showToast(`📖 Logged! +${selectedStars * 5} pts earned`);
  } catch (e) {
    showToast('⚠ Server error');
    console.error(e);
  }

  // Reset form
  document.getElementById('q-from').value  = '';
  document.getElementById('q-to').value    = '';
  document.getElementById('q-pages').value = '';
  document.getElementById('q-juz').value   = '';
  setStar(0);

  await renderQuranPage();
}

function getWeekStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().slice(0, 10);
}

async function renderQuranPage() {
  let allQuranLogs = [];
  let myLogs = [];
  try {
    const allRes = await fetch(`${API}/quran`);
    allQuranLogs = await allRes.json();
    myLogs = allQuranLogs.filter(l => l.student === currentStudent);
  } catch (e) { console.error(e); }

  // My logs
  const logsCont = document.getElementById('quran-logs');
  if (myLogs.length === 0) {
    logsCont.innerHTML = '<p style="color:var(--text-soft);text-align:center;padding:24px">No entries yet — log your first reading!</p>';
  } else {
    logsCont.innerHTML = myLogs.map(l => `
      <div class="quran-log-row">
        <div class="log-date">${l.date}</div>
        <div class="log-info">
          <div class="log-surah">📖 ${l.from_surah}${l.to_surah ? ' → ' + l.to_surah : ''}</div>
          <div class="log-detail">${l.pages ? l.pages + ' pages' : ''}${l.juz ? ' · Juz ' + l.juz : ''}</div>
        </div>
        <div class="log-stars">${'★'.repeat(l.stars)}${'☆'.repeat(5 - l.stars)}</div>
      </div>
    `).join('');
  }

  // Weekly board
  const weekStart = getWeekStart();
  const weeklyMap = {};
  allQuranLogs.filter(l => l.date >= weekStart).forEach(l => {
    weeklyMap[l.student] = (weeklyMap[l.student] || 0) + l.stars;
  });

  const weekly = Object.entries(weeklyMap)
    .map(([name, stars]) => ({ name, pts: stars * 5 }))
    .sort((a, b) => b.pts - a.pts);

  // Best Qari banner
  const best = weekly[0];
  document.getElementById('qari-name').textContent = best ? best.name : '—';
  document.getElementById('qari-pts').textContent  = best ? best.pts + ' pts' : '0 pts';

  // Weekly board
  const wBoard = document.getElementById('weekly-qari-board');
  if (weekly.length === 0) {
    wBoard.innerHTML = '<p style="color:var(--text-soft);text-align:center;padding:24px">No readings logged this week yet.</p>';
  } else {
    const wMax = weekly[0].pts || 1;
    wBoard.innerHTML = weekly.slice(0, 10).map((s, i) => `
      <div class="lb-row fade-in">
        <div class="lb-rank">${['🥇','🥈','🥉'][i] || (i + 1)}</div>
        ${avatarHtml(s.name, 40)}
        <div class="lb-name">${s.name}</div>
        <div class="lb-bar-wrap"><div class="lb-bar" style="width:${Math.round((s.pts/wMax)*100)}%;background:linear-gradient(90deg,#C9A84C,#e8c96e)"></div></div>
        <div class="lb-pts" style="color:#a07800">${s.pts} pts</div>
      </div>
    `).join('');
  }
}

// ── Toast ─────────────────────────────────────────────────
let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

// ── Photo Upload Handler ──────────────────────────────────
async function handlePhotoUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!currentStudent) { showToast('Please log in first'); return; }
  const ok = await uploadStudentPhoto(currentStudent, file);
  if (ok) {
    // Refresh everything with new photo
    await launchApp();
  }
  // Reset the input so the same file can be re-selected
  event.target.value = '';
}
