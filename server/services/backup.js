import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import AdmZip from 'adm-zip'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.join(__dirname, '..', '..')

const DATA_DIR = path.join(PROJECT_ROOT, 'data')
const UPLOADS_DIR = path.join(PROJECT_ROOT, 'uploads')
const BACKUP_DIR = path.join(PROJECT_ROOT, 'backups')

if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true })
}

const DATA_FILES = [
  'users.json',
  'groups.json',
  'vehicle_databases.json',
  'db_categories.json',
  'db_entries.json',
  'photos.json',
  'categories.json',
  'titles.json',
  'comments.json',
  'follows.json',
  'likes.json',
  'tickets.json',
  'announcements.json',
  'forum_posts.json',
  'forum_comments.json',
  'notifications.json',
  'rules.json',
  'private_messages.json',
  'verification_codes.json',
  'watermark.json',
  'site_config.json',
  'security_config.json',
  'airports.json'
]

export function createBackup(includeUploads = true) {
  const zip = new AdmZip()
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupName = `transphotos_backup_${timestamp}.zip`
  const backupPath = path.join(BACKUP_DIR, backupName)

  const manifest = {
    version: '1.0',
    created_at: new Date().toISOString(),
    include_uploads: includeUploads,
    data_files: []
  }

  DATA_FILES.forEach(filename => {
    const filePath = path.join(DATA_DIR, filename)
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath)
      zip.addFile(`data/${filename}`, content)
      manifest.data_files.push(filename)
    }
  })

  if (fs.existsSync(path.join(DATA_DIR, 'transphotos.db'))) {
    const dbContent = fs.readFileSync(path.join(DATA_DIR, 'transphotos.db'))
    zip.addFile('data/transphotos.db', dbContent)
    manifest.data_files.push('transphotos.db')
  }

  if (includeUploads && fs.existsSync(UPLOADS_DIR)) {
    function addDirectoryToZip(dirPath, zipPath) {
      const items = fs.readdirSync(dirPath)
      items.forEach(item => {
        const fullPath = path.join(dirPath, item)
        const stat = fs.statSync(fullPath)
        if (stat.isDirectory()) {
          addDirectoryToZip(fullPath, `${zipPath}${item}/`)
        } else {
          const content = fs.readFileSync(fullPath)
          zip.addFile(`${zipPath}${item}`, content)
        }
      })
    }
    addDirectoryToZip(UPLOADS_DIR, 'uploads/')
  }

  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)))

  zip.writeZip(backupPath)

  return {
    name: backupName,
    path: backupPath,
    size: fs.statSync(backupPath).size,
    created_at: new Date().toISOString()
  }
}

export function restoreBackup(zipPath) {
  const zip = new AdmZip(zipPath)
  const entries = zip.getEntries()

  let manifest = null
  const manifestEntry = entries.find(e => e.entryName === 'manifest.json')
  if (manifestEntry) {
    try {
      manifest = JSON.parse(manifestEntry.getData().toString('utf8'))
    } catch (e) {
      // 没有 manifest，尝试直接恢复
    }
  }

  const tempDir = path.join(BACKUP_DIR, `restore_${Date.now()}`)
  fs.mkdirSync(tempDir, { recursive: true })

  try {
    zip.extractAllTo(tempDir, true)

    const tempDataDir = path.join(tempDir, 'data')
    const tempUploadsDir = path.join(tempDir, 'uploads')

    let restoredFiles = []

    if (fs.existsSync(tempDataDir)) {
      const files = fs.readdirSync(tempDataDir)
      files.forEach(filename => {
        const srcPath = path.join(tempDataDir, filename)
        const destPath = path.join(DATA_DIR, filename)
        if (fs.statSync(srcPath).isFile()) {
          fs.copyFileSync(srcPath, destPath)
          restoredFiles.push(`data/${filename}`)
        }
      })
    }

    if (fs.existsSync(tempUploadsDir)) {
      function copyDir(src, dest) {
        if (!fs.existsSync(dest)) {
          fs.mkdirSync(dest, { recursive: true })
        }
        const items = fs.readdirSync(src)
        items.forEach(item => {
          const srcPath = path.join(src, item)
          const destPath = path.join(dest, item)
          const stat = fs.statSync(srcPath)
          if (stat.isDirectory()) {
            copyDir(srcPath, destPath)
          } else {
            fs.copyFileSync(srcPath, destPath)
            restoredFiles.push(`uploads/${item}`)
          }
        })
      }
      copyDir(tempUploadsDir, UPLOADS_DIR)
    }

    try {
      fs.rmSync(tempDir, { recursive: true, force: true })
    } catch (e) {}

    return {
      success: true,
      restored_count: restoredFiles.length,
      restored_files: restoredFiles.slice(0, 20),
      manifest
    }
  } catch (e) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true })
    } catch (e2) {}
    throw e
  }
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return []
  
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.endsWith('.zip'))
    .map(f => {
      const fullPath = path.join(BACKUP_DIR, f)
      const stat = fs.statSync(fullPath)
      return {
        name: f,
        size: stat.size,
        created_at: stat.mtime.toISOString(),
        path: fullPath
      }
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  
  return files
}

export function deleteBackup(filename) {
  const filePath = path.join(BACKUP_DIR, filename)
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath)
    return true
  }
  return false
}

export function getBackupPath(filename) {
  return path.join(BACKUP_DIR, filename)
}

export default {
  createBackup,
  restoreBackup,
  listBackups,
  deleteBackup,
  getBackupPath
}
