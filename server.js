/* ═══════════════════════════════════════════
   MADRASA HABIT TRACKER — server.js
   Backend: Express + SQLite
═══════════════════════════════════════════ */

const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const fs       = require('fs');
const multer   = require('multer');
const Database = require('better-sqlite3');

const app = express();
const PORT = 3000;

// ── Middleware ────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));  // Serve index.html etc.
app.use('/photos', express.static(path.join(__dirname, 'photos')));

// ── Multer config for photo uploads ──────────────────────
const photosDir = path.join(__dirname, 'photos');
if (!fs.existsSync(photosDir)) fs.mkdirSync(photosDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, photosDir),
  filename: (req, file, cb) => {
    // Use student name as filename (sanitized)
    const studentName = req.body.student || 'unknown';
    const safeName = studentName.replace(/[^a-zA-Z0-9\- ]/g, '').replace(/\s+/g, '_').toLowerCase();
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, safeName + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp/;
    if (allowed.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only jpg, png, webp allowed'));
  }
});

// ── Database Setup ────────────────────────────────────────
const db = new Database(path.join(__dirname, 'database.sqlite'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS students (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL
  );

  CREATE TABLE IF NOT EXISTS habit_logs (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    student  TEXT NOT NULL,
    date     TEXT NOT NULL,
    habit_id TEXT NOT NULL,
    done     INTEGER DEFAULT 1,
    UNIQUE(student, date, habit_id)
  );

  CREATE TABLE IF NOT EXISTS quran_logs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    student   TEXT NOT NULL,
    date      TEXT NOT NULL,
    from_surah TEXT,
    to_surah   TEXT,
    pages     INTEGER DEFAULT 0,
    juz       INTEGER DEFAULT 0,
    stars     INTEGER DEFAULT 0
  );
`);

// ── Seed Students ──────────────────────────────────────────
const DEFAULT_STUDENTS = [
  "Abdullah Al-Rashid", "Ahmad Khalid", "Ali Hassan", "Bilal Umar",
  "Dawud Ibrahim", "Hamza Malik", "Ibrahim Yusuf", "Ismail Tariq",
  "Khalid Nasser", "Muhammad Anas", "Omar Farooq", "Salman Faris",
  "Sufyan Adnan", "Umar Zubair", "Uthman Siddiq", "Yahya Kareem",
  "Yusuf Saeed", "Zaid Mustafa", "Zakariya Rafiq", "Noor Ahmed"
];

const insertStudent = db.prepare('INSERT OR IGNORE INTO students (name) VALUES (?)');
const seedTx = db.transaction(() => {
  DEFAULT_STUDENTS.forEach(name => insertStudent.run(name));
});
seedTx();

// ═══════════════════════════════════════════
//  API ROUTES
// ═══════════════════════════════════════════

// ── GET all students ──────────────────────────────────────
app.get('/api/students', (req, res) => {
  const rows = db.prepare('SELECT name FROM students ORDER BY name').all();
  res.json(rows.map(r => r.name));
});

// ── POST add a student ────────────────────────────────────
app.post('/api/students', (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });
  try {
    db.prepare('INSERT INTO students (name) VALUES (?)').run(name.trim());
    res.json({ success: true });
  } catch (e) {
    res.status(409).json({ error: 'Student already exists' });
  }
});

// ── GET habit logs for a student on a date ─────────────────
app.get('/api/habits', (req, res) => {
  const { student, date } = req.query;
  if (!student || !date) return res.status(400).json({ error: 'student and date required' });
  const rows = db.prepare('SELECT habit_id FROM habit_logs WHERE student = ? AND date = ?').all(student, date);
  const log = {};
  rows.forEach(r => { log[r.habit_id] = true; });
  res.json(log);
});

// ── POST toggle a habit ────────────────────────────────────
app.post('/api/habits/toggle', (req, res) => {
  const { student, date, habit_id } = req.body;
  if (!student || !date || !habit_id) return res.status(400).json({ error: 'student, date, habit_id required' });

  const existing = db.prepare('SELECT id FROM habit_logs WHERE student = ? AND date = ? AND habit_id = ?').get(student, date, habit_id);
  if (existing) {
    db.prepare('DELETE FROM habit_logs WHERE id = ?').run(existing.id);
    res.json({ done: false });
  } else {
    db.prepare('INSERT INTO habit_logs (student, date, habit_id) VALUES (?, ?, ?)').run(student, date, habit_id);
    res.json({ done: true });
  }
});

// ── GET all habit logs (for leaderboard) ───────────────────
app.get('/api/habits/all', (req, res) => {
  const rows = db.prepare('SELECT student, habit_id FROM habit_logs').all();
  res.json(rows);
});

// ── POST a quran reading log ──────────────────────────────
app.post('/api/quran', (req, res) => {
  const { student, date, from_surah, to_surah, pages, juz, stars } = req.body;
  if (!student || !date || !from_surah || !stars) return res.status(400).json({ error: 'Required fields missing' });
  db.prepare('INSERT INTO quran_logs (student, date, from_surah, to_surah, pages, juz, stars) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(student, date, from_surah || '', to_surah || '', pages || 0, juz || 0, stars || 0);
  res.json({ success: true });
});

// ── GET quran logs for a student ──────────────────────────
app.get('/api/quran', (req, res) => {
  const { student } = req.query;
  if (student) {
    const rows = db.prepare('SELECT * FROM quran_logs WHERE student = ? ORDER BY date DESC').all(student);
    res.json(rows);
  } else {
    const rows = db.prepare('SELECT * FROM quran_logs ORDER BY date DESC').all();
    res.json(rows);
  }
});

// ── GET all quran logs (for leaderboard / weekly qari) ────
app.get('/api/quran/all', (req, res) => {
  const rows = db.prepare('SELECT student, stars, date FROM quran_logs').all();
  res.json(rows);
});

// ── POST upload a student photo ───────────────────────────
app.post('/api/photo/upload', upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ success: true, filename: req.file.filename, path: `/photos/${req.file.filename}` });
});

// ── GET check if a student has a photo ────────────────────
app.get('/api/photo/:student', (req, res) => {
  const studentName = req.params.student;
  const safeName = studentName.replace(/[^a-zA-Z0-9\- ]/g, '').replace(/\s+/g, '_').toLowerCase();
  const exts = ['.jpg', '.jpeg', '.png', '.webp'];
  for (const ext of exts) {
    const filePath = path.join(photosDir, safeName + ext);
    if (fs.existsSync(filePath)) {
      return res.json({ hasPhoto: true, url: `/photos/${safeName}${ext}` });
    }
  }
  res.json({ hasPhoto: false, url: null });
});

// ── GET all student photos ────────────────────────────────
app.get('/api/photos', (req, res) => {
  const files = fs.readdirSync(photosDir);
  const photoMap = {};
  const students = db.prepare('SELECT name FROM students ORDER BY name').all();
  students.forEach(s => {
    const safeName = s.name.replace(/[^a-zA-Z0-9\- ]/g, '').replace(/\s+/g, '_').toLowerCase();
    const match = files.find(f => f.startsWith(safeName + '.'));
    if (match) photoMap[s.name] = `/photos/${match}`;
  });
  res.json(photoMap);
});

// ═══════════════════════════════════════════
//  START SERVER
// ═══════════════════════════════════════════
app.listen(PORT, () => {
  console.log(`\n  ☽  Madrasa Habit Tracker Backend`);
  console.log(`  ─────────────────────────────────`);
  console.log(`  Server running at: http://localhost:${PORT}`);
  console.log(`  Database: database.sqlite\n`);
});
