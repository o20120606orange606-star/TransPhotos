import Database from 'better-sqlite3'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import bcrypt from 'bcryptjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dbPath = path.join(__dirname, '../data/transphotos.db')

if (!fs.existsSync(path.dirname(dbPath))) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
}

const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

export function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      avatar TEXT,
      bio TEXT,
      title TEXT,
      role TEXT DEFAULT 'user',
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      icon TEXT,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      description TEXT,
      registration TEXT,
      aircraft_type TEXT,
      airport TEXT,
      image_path TEXT,
      thumbnail_path TEXT,
      category_id INTEGER,
      user_id INTEGER,
      status TEXT DEFAULT 'pending',
      likes INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0,
      reviewed_by INTEGER,
      reviewed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (category_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      photo_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (photo_id) REFERENCES photos(id),
      UNIQUE(user_id, photo_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      photo_id INTEGER,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (photo_id) REFERENCES photos(id)
    );

    CREATE TABLE IF NOT EXISTS verification_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      code TEXT NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS captchas (
      id TEXT PRIMARY KEY,
      answer TEXT NOT NULL,
      expires_at DATETIME NOT NULL
    );
  `)

  const defaultCategories = [
    { name: '普通涂装', icon: 'plane', sort: 1 },
    { name: '特殊涂装', icon: 'palette', sort: 2 },
    { name: '风格图', icon: 'sparkles', sort: 3 },
    { name: '军机', icon: 'shield', sort: 4 },
    { name: '机场', icon: 'building', sort: 5 },
    { name: '夜拍图片', icon: 'moon', sort: 6 },
    { name: '货机', icon: 'package', sort: 7 },
    { name: '机翼特写', icon: 'rocket', sort: 8 },
    { name: '驾驶舱', icon: 'monitor', sort: 9 },
    { name: '航空餐食', icon: 'utensils', sort: 10 }
  ]

  const stmt = db.prepare('INSERT OR IGNORE INTO categories (name, icon, sort_order) VALUES (?, ?, ?)')
  defaultCategories.forEach(cat => {
    stmt.run(cat.name, cat.icon, cat.sort)
  })

  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get()
  if (userCount.count === 0) {
    const hashedPassword = bcrypt.hashSync('admin123', 10)
    db.prepare('INSERT INTO users (username, email, password, role, title) VALUES (?, ?, ?, ?, ?)').run(
      'superadmin',
      'admin@transphotos.com',
      hashedPassword,
      'superadmin',
      '超级管理员'
    )

    const adminHash = bcrypt.hashSync('admin123', 10)
    db.prepare('INSERT INTO users (username, email, password, role, title) VALUES (?, ?, ?, ?, ?)').run(
      'admin',
      'admin2@transphotos.com',
      adminHash,
      'admin',
      '内容审核员'
    )

    console.log('✨ 默认账户创建成功:')
    console.log('   超级管理员: superadmin / admin123')
    console.log('   管理员: admin / admin123')
  }

  console.log('✅ 数据库初始化完成')
}

export default db
