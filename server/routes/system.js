import express from 'express'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import multer from 'multer'
import AdmZip from 'adm-zip'
import bcrypt from 'bcryptjs'
import {
  createBackup as createBackupService,
  restoreBackup as restoreBackupService,
  listBackups as listBackupsService,
  deleteBackup as deleteBackupService,
  getBackupPath
} from '../services/backup.js'
import {
  startUpgrade,
  getUpgradeStatus,
  getUpgradeHistory
} from '../services/upgrader.js'
import {
  getMailConfigPublic,
  saveMailConfig,
  testMailConfig,
  isMailEnabled
} from '../services/mailer.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.join(__dirname, '..', '..')

const router = express.Router()

const DATA_DIRS = ['data', 'uploads']
const SKIP_DIRS = ['node_modules', '.git', '.trae', 'dist', '.upgrade_temp']

function fastDirSize(dirPath) {
  let totalSize = 0
  let fileCount = 0
  let dirCount = 0
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      if (SKIP_DIRS.includes(entry.name)) continue
      if (entry.name.startsWith('.backup_')) continue
      const fullPath = path.join(dirPath, entry.name)
      if (entry.isDirectory()) {
        dirCount++
        const sub = fastDirSize(fullPath)
        totalSize += sub.size
        fileCount += sub.files
        dirCount += sub.dirs
      } else if (entry.isFile()) {
        fileCount++
        try { totalSize += fs.statSync(fullPath).size } catch {}
      }
    }
  } catch {}
  return { size: totalSize, files: fileCount, dirs: dirCount }
}

function countNodeModulesSize(dirPath) {
  let size = 0
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name === '.bin' || entry.name.startsWith('.')) continue
      const fullPath = path.join(dirPath, entry.name)
      if (entry.isDirectory()) {
        size += countNodeModulesSize(fullPath)
      } else if (entry.isFile()) {
        try { size += fs.statSync(fullPath).size } catch {}
      }
    }
  } catch {}
  return size
}

router.get('/storage', (req, res) => {
  try {
    const projectStats = fastDirSize(PROJECT_ROOT)
    const projectSize = projectStats.size

    const breakdown = []
    const topItems = ['src', 'server', 'data', 'uploads']
    for (const name of topItems) {
      const dirPath = path.join(PROJECT_ROOT, name)
      if (fs.existsSync(dirPath)) {
        const sub = fastDirSize(dirPath)
        breakdown.push({ name, size: sub.size, sizeFormatted: formatSize(sub.size), percent: projectSize > 0 ? Math.round((sub.size / projectSize) * 100) : 0 })
      }
    }

    const distPath = path.join(PROJECT_ROOT, 'dist')
    if (fs.existsSync(distPath)) {
      const distStat = fastDirSize(distPath)
      breakdown.push({ name: 'dist', size: distStat.size, sizeFormatted: formatSize(distStat.size), percent: projectSize > 0 ? Math.round((distStat.size / projectSize) * 100) : 0 })
    }

    let rootFilesSize = 0
    let rootFileCount = 0
    try {
      const rootEntries = fs.readdirSync(PROJECT_ROOT, { withFileTypes: true })
      for (const entry of rootEntries) {
        if ([...topItems, 'dist', 'node_modules', '.git', '.trae'].includes(entry.name)) continue
        if (entry.name.startsWith('.backup_') || entry.name.startsWith('.')) continue
        const fp = path.join(PROJECT_ROOT, entry.name)
        if (entry.isFile()) {
          try { rootFilesSize += fs.statSync(fp).size; rootFileCount++ } catch {}
        }
      }
    } catch {}
    if (rootFilesSize > 0) {
      breakdown.push({ name: '其他文件', size: rootFilesSize, sizeFormatted: formatSize(rootFilesSize), percent: projectSize > 0 ? Math.round((rootFilesSize / projectSize) * 100) : 0 })
    }

    breakdown.sort((a, b) => b.size - a.size)

    res.json({
      success: true,
      totalSize: projectSize,
      totalSizeFormatted: formatSize(projectSize),
      totalFiles: projectStats.files + rootFileCount,
      totalDirs: projectStats.dirs,
      breakdown
    })
  } catch (e) {
    res.status(500).json({ error: '获取存储统计失败: ' + e.message })
  }
})

const TEXT_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.json', '.css', '.html', '.htm', '.md',
  '.txt', '.xml', '.yml', '.yaml', '.env', '.gitignore', '.eslintrc',
  '.prettierrc', '.babelrc', '.cfg', '.ini', '.conf', '.sh', '.bat',
  '.ps1', '.cmd', '.svg', '.ico', '.webmanifest'
])

const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.ico', '.svg'
])

function isPathSafe(requestedPath) {
  const resolved = path.resolve(PROJECT_ROOT, requestedPath)
  return resolved.startsWith(PROJECT_ROOT)
}

function safeJoin(...parts) {
  const resolved = path.resolve(PROJECT_ROOT, path.join(...parts))
  if (!resolved.startsWith(PROJECT_ROOT)) return null
  return resolved
}

function formatSize(bytes) {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

function getDirSize(dirPath, skipDirs = SKIP_DIRS) {
  let totalSize = 0
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name)
      if (skipDirs.includes(entry.name)) continue
      if (entry.isDirectory()) {
        totalSize += getDirSize(fullPath, skipDirs)
      } else if (entry.isFile()) {
        try { totalSize += fs.statSync(fullPath).size } catch {}
      }
    }
  } catch {}
  return totalSize
}

function getDirStats(dirPath, relativePath = '', skipDirs = SKIP_DIRS) {
  const stats = { total: 0, files: 0, dirs: 0, breakdown: {} }
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      if (skipDirs.includes(entry.name)) continue
      const fullPath = path.join(dirPath, entry.name)
      const relPath = relativePath ? `${relativePath}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        stats.dirs++
        const dirSize = getDirSize(fullPath, skipDirs)
        stats.total += dirSize
        stats.breakdown[relPath] = { type: 'dir', size: dirSize, sizeFormatted: formatSize(dirSize) }
        const subStats = getDirStats(fullPath, relPath, skipDirs)
        stats.files += subStats.files
        stats.dirs += subStats.dirs
      } else if (entry.isFile()) {
        stats.files++
        try {
          const size = fs.statSync(fullPath).size
          stats.total += size
        } catch {}
      }
    }
  } catch {}
  return stats
}

function listDirectory(dirPath, relBase = '') {
  const items = []
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      if (SKIP_DIRS.includes(entry.name) && entry.isDirectory()) continue
      const fullPath = path.join(dirPath, entry.name)
      const relPath = relBase ? `${relBase}/${entry.name}` : entry.name
      let stat
      try { stat = fs.statSync(fullPath) } catch { continue }

      items.push({
        name: entry.name,
        path: relPath,
        isDirectory: entry.isDirectory(),
        size: stat.size,
        sizeFormatted: entry.isDirectory() ? '' : formatSize(stat.size),
        modified: stat.mtime.toISOString(),
        extension: entry.isDirectory() ? '' : path.extname(entry.name).toLowerCase()
      })
    }
    items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1
      if (!a.isDirectory && b.isDirectory) return 1
      return a.name.localeCompare(b.name)
    })
  } catch (e) {
    return { error: e.message }
  }
  return items
}

function systemAuthMiddleware(req, res, next) {
  if (!req.user || req.user.role !== 'system') {
    return res.status(403).json({ error: '需要系统账号权限' })
  }
  next()
}

router.use(systemAuthMiddleware)

router.get('/files', (req, res) => {
  const reqPath = req.query.path || ''
  if (!isPathSafe(reqPath)) return res.status(400).json({ error: '非法路径' })
  const targetPath = reqPath ? safeJoin(reqPath) : PROJECT_ROOT
  if (!targetPath) return res.status(400).json({ error: '非法路径' })
  if (!fs.existsSync(targetPath)) return res.status(404).json({ error: '路径不存在' })
  if (!fs.statSync(targetPath).isDirectory()) return res.status(400).json({ error: '路径不是目录' })

  const items = listDirectory(targetPath, reqPath)
  if (items.error) return res.status(500).json({ error: items.error })

  const parent = reqPath ? path.dirname(reqPath) : null
  res.json({
    success: true,
    currentPath: reqPath || '/',
    parentPath: parent && parent !== '.' ? parent : null,
    items
  })
})

router.get('/file/read', (req, res) => {
  const reqPath = req.query.path
  if (!reqPath) return res.status(400).json({ error: '缺少文件路径' })
  if (!isPathSafe(reqPath)) return res.status(400).json({ error: '非法路径' })
  const filePath = safeJoin(reqPath)
  if (!filePath) return res.status(400).json({ error: '非法路径' })
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: '文件不存在' })

  const stat = fs.statSync(filePath)
  if (stat.isDirectory()) return res.status(400).json({ error: '不能读取目录' })
  if (stat.size > 5 * 1024 * 1024) return res.status(400).json({ error: '文件过大（>5MB），不能在线编辑' })

  const ext = path.extname(filePath).toLowerCase()
  const isText = TEXT_EXTENSIONS.has(ext)
  const isImage = IMAGE_EXTENSIONS.has(ext)

  if (!isText && !isImage) {
    return res.json({ success: true, type: 'binary', name: path.basename(filePath), size: stat.size, sizeFormatted: formatSize(stat.size) })
  }

  if (isImage) {
    const urlPath = '/' + path.relative(PROJECT_ROOT, filePath).replace(/\\/g, '/')
    return res.json({
      success: true,
      type: 'image',
      name: path.basename(filePath),
      size: stat.size,
      sizeFormatted: formatSize(stat.size),
      url: urlPath
    })
  }

  try {
    const content = fs.readFileSync(filePath, 'utf-8')
    res.json({
      success: true,
      type: 'text',
      name: path.basename(filePath),
      size: stat.size,
      sizeFormatted: formatSize(stat.size),
      content,
      extension: ext
    })
  } catch (e) {
    res.status(500).json({ error: '读取文件失败: ' + e.message })
  }
})

router.post('/file/write', express.json({ limit: '10mb' }), (req, res) => {
  const { filePath: reqPath, content } = req.body
  if (!reqPath) return res.status(400).json({ error: '缺少文件路径' })
  if (typeof content !== 'string') return res.status(400).json({ error: '内容必须为字符串' })
  if (!isPathSafe(reqPath)) return res.status(400).json({ error: '非法路径' })
  const targetPath = safeJoin(reqPath)
  if (!targetPath) return res.status(400).json({ error: '非法路径' })

  const ext = path.extname(targetPath).toLowerCase()
  if (!TEXT_EXTENSIONS.has(ext)) return res.status(400).json({ error: '不支持编辑此文件类型' })

  try {
    const dir = path.dirname(targetPath)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(targetPath, content, 'utf-8')
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '写入文件失败: ' + e.message })
  }
})

router.delete('/file', (req, res) => {
  const reqPath = req.query.path
  if (!reqPath) return res.status(400).json({ error: '缺少路径' })
  if (!isPathSafe(reqPath)) return res.status(400).json({ error: '非法路径' })
  const targetPath = safeJoin(reqPath)
  if (!targetPath) return res.status(400).json({ error: '非法路径' })
  if (!fs.existsSync(targetPath)) return res.status(404).json({ error: '路径不存在' })

  const protectedPaths = ['.', 'server', 'src', 'data', 'uploads', 'index.html', 'package.json', 'vite.config.js']
  if (protectedPaths.includes(reqPath)) {
    return res.status(400).json({ error: '受保护的核心路径不能删除' })
  }

  try {
    fs.rmSync(targetPath, { recursive: true, force: true })
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '删除失败: ' + e.message })
  }
})

router.post('/dir/create', express.json(), (req, res) => {
  const { dirPath: reqPath } = req.body
  if (!reqPath) return res.status(400).json({ error: '缺少目录路径' })
  if (!isPathSafe(reqPath)) return res.status(400).json({ error: '非法路径' })
  const targetPath = safeJoin(reqPath)
  if (!targetPath) return res.status(400).json({ error: '非法路径' })

  try {
    fs.mkdirSync(targetPath, { recursive: true })
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '创建目录失败: ' + e.message })
  }
})

const sysUploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = req.body.uploadDir || ''
    const targetDir = uploadDir ? safeJoin(uploadDir) : PROJECT_ROOT
    if (!targetDir) return cb(new Error('非法路径'))
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })
    cb(null, targetDir)
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname)
  }
})
const sysUpload = multer({ storage: sysUploadStorage, limits: { fileSize: 100 * 1024 * 1024 } })

router.post('/file/upload', sysUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未上传文件' })
  res.json({ success: true, fileName: req.file.filename, size: req.file.size })
})

router.post('/file/batch-upload', sysUpload.array('files', 50), (req, res) => {
  if (!req.files || req.files.length === 0) return res.status(400).json({ error: '未上传文件' })
  const results = req.files.map(f => ({ fileName: f.filename, size: f.size }))
  res.json({ success: true, count: results.length, files: results })
})

const UPGRADE_TEMP_DIR = path.join(PROJECT_ROOT, '.upgrade_temp')

function copyDirRecursive(src, dst, options = {}) {
  const { overwrite = true, preserveData = false, dataDirs = [] } = options

  if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true })

  const entries = fs.readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name)
    const dstPath = path.join(dst, entry.name)

    if (entry.name === 'node_modules' || entry.name === '.git') continue

    if (entry.isDirectory()) {
      const isDataDir = dataDirs.includes(entry.name)
      if (preserveData && isDataDir) {
        copyDirRecursive(srcPath, dstPath, { overwrite: false, preserveData: true, dataDirs })
      } else {
        if (!fs.existsSync(dstPath)) fs.mkdirSync(dstPath, { recursive: true })
        copyDirRecursive(srcPath, dstPath, { overwrite, preserveData, dataDirs })
      }
    } else if (entry.isFile()) {
      const isInDataDir = dataDirs.some(dd => dstPath.includes(path.sep + dd + path.sep) || dstPath.includes('/' + dd + '/'))
      if (preserveData && isInDataDir && fs.existsSync(dstPath)) continue
      if (!overwrite && fs.existsSync(dstPath)) continue
      const dstDir = path.dirname(dstPath)
      if (!fs.existsSync(dstDir)) fs.mkdirSync(dstDir, { recursive: true })
      fs.copyFileSync(srcPath, dstPath)
    }
  }
}

const upgradeStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(UPGRADE_TEMP_DIR)) fs.mkdirSync(UPGRADE_TEMP_DIR, { recursive: true })
    cb(null, UPGRADE_TEMP_DIR)
  },
  filename: (req, file, cb) => {
    cb(null, 'upgrade_' + Date.now() + '.zip')
  }
})
const upgradeUpload = multer({ storage: upgradeStorage, limits: { fileSize: 500 * 1024 * 1024 } })

// 上传升级包并进入后台自动处理（自动关站、备份、更新代码、迁移数据、重开站点、可选重启）
router.post('/upgrade', upgradeUpload.single('package'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请上传升级包（zip格式）' })

  const task = startUpgrade(req.file.path)
  if (!task.ok) {
    // 已有任务在运行，清理刚上传的包并提示
    try { fs.rmSync(req.file.path, { force: true }) } catch {}
    return res.status(409).json({ error: task.reason || '已有升级在进行中' })
  }

  res.json({
    success: true,
    message: '升级已开始，网站将自动进入维护状态并在后台完成升级。你可以离开此页面，稍后回来查看进度。',
    taskId: task.id
  })
})

// 查询最近一次/正在进行的升级状态（持久化，重启后仍可读）
router.get('/upgrade/task', (req, res) => {
  const st = getUpgradeStatus()
  if (!st) return res.json({ success: true, task: null })
  // 避免把完整 log 拉爆，仅返回概要 + 最近若干条日志
  res.json({
    success: true,
    task: {
      id: st.id,
      status: st.status,
      stage: st.stage,
      progress: st.progress,
      startedAt: st.startedAt,
      finishedAt: st.finishedAt,
      packageInfo: st.packageInfo,
      backupDir: st.backupDir,
      migration: st.migration,
      results: st.results,
      error: st.error,
      restartRequired: st.restartRequired,
      log: (st.log || []).slice(-200)
    }
  })
})

// 升级历史
router.get('/upgrade/history', (req, res) => {
  res.json({ success: true, history: getUpgradeHistory() })
})

// ========== 用户管理 ==========
const DATA_DIR = path.join(PROJECT_ROOT, 'data')
function readData(file, def) {
  const p = path.join(DATA_DIR, file)
  if (!fs.existsSync(p)) return def
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return def }
}
function writeData(file, data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2))
}

// These will be set via initialize()
let sharedUsers = null
let sharedWriteJSON = null

export function initializeSystem(options) {
  sharedUsers = options.users
  sharedWriteJSON = options.writeJSON
}

function getUsers() {
  return sharedUsers || readData('users.json', [])
}
function saveUsers(u) {
  if (sharedWriteJSON && sharedUsers) {
    sharedWriteJSON('users.json', u)
    const copy = JSON.parse(JSON.stringify(u))
    sharedUsers.length = 0
    copy.forEach(user => sharedUsers.push(user))
  } else {
    writeData('users.json', u)
  }
}

router.get('/users', (req, res) => {
  try {
    const users = getUsers()
    const list = users.map(u => ({
      id: u.id,
      username: u.username,
      email: u.email,
      name: u.name || u.username,
      role: u.role,
      status: u.status || 'active',
      createdAt: u.created_at,
      avatar: u.avatar || '',
      title: u.title || '',
      banned: u.banned || false,
      banReason: u.ban_reason || ''
    }))
    res.json({ success: true, users: list })
  } catch (e) {
    res.status(500).json({ error: '获取用户列表失败: ' + e.message })
  }
})

router.post('/users', (req, res) => {
  try {
    const { username, password, email, role } = req.body
    if (!username || !password) return res.status(400).json({ error: '用户名和密码不能为空' })
    if (!['user', 'admin', 'superadmin'].includes(role)) return res.status(400).json({ error: '无效的角色' })

    const users = getUsers()
    if (users.find(u => u.username === username)) return res.status(400).json({ error: '用户名已存在' })

    const maxId = users.reduce((m, u) => Math.max(m, u.id || 0), 0)
    const newUser = {
      id: maxId + 1,
      username,
      email: email || '',
      password: bcrypt.hashSync(password, 10),
      role,
      status: 'active',
      titles: [],
      displayed_titles: [],
      created_at: new Date().toISOString(),
      avatar: '',
      name: username,
      bio: '',
      banned: false,
      ban_reason: ''
    }
    users.push(newUser)
    saveUsers(users)
    res.json({ success: true, user: { ...newUser, password: undefined } })
  } catch (e) {
    res.status(500).json({ error: '创建用户失败: ' + e.message })
  }
})

router.put('/users/:id/role', (req, res) => {
  try {
    const userId = parseInt(req.params.id)
    const { role } = req.body
    if (!['user', 'admin', 'superadmin'].includes(role)) return res.status(400).json({ error: '无效的角色' })

    const users = getUsers()
    const user = users.find(u => u.id === userId)
    if (!user) return res.status(404).json({ error: '用户不存在' })
    if (user.role === 'system') return res.status(403).json({ error: '不能修改系统账号的角色' })

    user.role = role
    saveUsers(users)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '修改角色失败: ' + e.message })
  }
})

router.delete('/users/:id', (req, res) => {
  try {
    const userId = parseInt(req.params.id)
    const users = getUsers()
    const idx = users.findIndex(u => u.id === userId)
    if (idx === -1) return res.status(404).json({ error: '用户不存在' })
    if (users[idx].role === 'system') return res.status(403).json({ error: '不能删除系统账号' })
    if (users[idx].role === 'superadmin') {
      const superadminCount = users.filter(u => u.role === 'superadmin').length
      if (superadminCount <= 1) return res.status(400).json({ error: '至少保留一个超级管理员' })
    }
    users.splice(idx, 1)
    saveUsers(users)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '删除用户失败: ' + e.message })
  }
})

router.put('/users/:id/status', (req, res) => {
  try {
    const userId = parseInt(req.params.id)
    const { status } = req.body
    if (!['active', 'suspended', 'banned'].includes(status)) return res.status(400).json({ error: '无效的状态' })

    const users = getUsers()
    const user = users.find(u => u.id === userId)
    if (!user) return res.status(404).json({ error: '用户不存在' })
    if (user.role === 'system') return res.status(403).json({ error: '不能修改系统账号状态' })

    user.status = status
    user.banned = status === 'banned'
    saveUsers(users)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '修改状态失败: ' + e.message })
  }
})

router.put('/users/:id/password', (req, res) => {
  try {
    const userId = parseInt(req.params.id)
    const { password } = req.body
    if (!password || password.length < 6) return res.status(400).json({ error: '密码至少6位' })

    const users = getUsers()
    const user = users.find(u => u.id === userId)
    if (!user) return res.status(404).json({ error: '用户不存在' })

    user.password = bcrypt.hashSync(password, 10)
    saveUsers(users)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '重置密码失败: ' + e.message })
  }
})

// ========== 网站开关 ==========
const SITE_CONFIG_FILE = 'site_config.json'
const DEFAULT_SITE_CONFIG = {
  siteOpen: true,
  closedMessage: '欢迎来到Transphotos，网站尚未开启，请耐心等待！',
  upload: {
    maxImageSizeMB: 20,
    maxVideoSizeMB: 100,
    maxFilesPerUpload: 10,
    imageCompression: {
      enabled: true,
      defaultQuality: 80,
      maxWidth: 3000,
      maxHeight: 3000,
      allowUserSelect: true
    },
    videoCompression: {
      enabled: true,
      defaultQuality: 'medium',
      allowUserSelect: true
    }
  }
}

export function getSiteConfig() {
  const saved = readData(SITE_CONFIG_FILE, {})
  return {
    ...DEFAULT_SITE_CONFIG,
    ...saved,
    upload: {
      ...DEFAULT_SITE_CONFIG.upload,
      ...(saved.upload || {}),
      imageCompression: {
        ...DEFAULT_SITE_CONFIG.upload.imageCompression,
        ...(saved.upload?.imageCompression || {})
      },
      videoCompression: {
        ...DEFAULT_SITE_CONFIG.upload.videoCompression,
        ...(saved.upload?.videoCompression || {})
      }
    }
  }
}
function setSiteConfig(cfg) {
  writeData(SITE_CONFIG_FILE, { ...getSiteConfig(), ...cfg })
}

router.get('/site-config', (req, res) => {
  res.json({ success: true, config: getSiteConfig() })
})

router.put('/site-config', (req, res) => {
  try {
    const { siteOpen, closedMessage, upload } = req.body
    const updates = {}
    if (siteOpen !== undefined) updates.siteOpen = !!siteOpen
    if (closedMessage !== undefined) updates.closedMessage = closedMessage || ''
    if (upload !== undefined) {
      const current = getSiteConfig()
      updates.upload = {
        ...current.upload,
        ...upload,
        imageCompression: {
          ...current.upload.imageCompression,
          ...(upload.imageCompression || {})
        },
        videoCompression: {
          ...current.upload.videoCompression,
          ...(upload.videoCompression || {})
        }
      }
    }
    setSiteConfig(updates)
    res.json({ success: true, config: getSiteConfig() })
  } catch (e) {
    res.status(500).json({ error: '保存失败: ' + e.message })
  }
})

// ========== 安全设置 ==========
const SECURITY_CONFIG_FILE = 'security_config.json'
const DEFAULT_SECURITY_CONFIG = {
  enabled: true,
  rateLimit: {
    enabled: true,
    strictness: 'medium',
    apiMaxRequests: 100,
    apiWindowMs: 900000,
    authMaxRequests: 10,
    authWindowMs: 900000,
    uploadMaxRequests: 30,
    uploadWindowMs: 3600000,
    sendCodeMaxRequests: 5,
    sendCodeWindowMs: 3600000
  },
  antiCrawler: {
    enabled: true,
    strictness: 'medium',
    blockEmptyUA: true,
    blockSuspiciousPaths: true
  },
  xssProtection: {
    enabled: true,
    strictness: 'medium'
  },
  securityHeaders: {
    enabled: true,
    csp: true,
    hsts: true,
    frameguard: true
  }
}

function getSecurityConfig() {
  return readData(SECURITY_CONFIG_FILE, DEFAULT_SECURITY_CONFIG)
}

function setSecurityConfig(cfg) {
  writeData(SECURITY_CONFIG_FILE, { ...getSecurityConfig(), ...cfg })
}

router.get('/security-config', (req, res) => {
  res.json({ success: true, config: getSecurityConfig() })
})

router.put('/security-config', (req, res) => {
  try {
    const config = req.body
    setSecurityConfig(config)
    res.json({ success: true, config: getSecurityConfig() })
  } catch (e) {
    res.status(500).json({ error: '保存失败: ' + e.message })
  }
})

// ========== 修改系统账号密码 ==========
router.put('/change-password', (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body
    if (!oldPassword || !newPassword) return res.status(400).json({ error: '请输入旧密码和新密码' })
    if (newPassword.length < 6) return res.status(400).json({ error: '新密码至少6位' })
    
    const users = getUsers()
    const systemUser = users.find(u => u.role === 'system')
    if (!systemUser) return res.status(404).json({ error: '系统账号不存在' })
    
    if (!bcrypt.compareSync(oldPassword, systemUser.password)) {
      return res.status(400).json({ error: '旧密码错误' })
    }
    
    systemUser.password = bcrypt.hashSync(newPassword, 10)
    saveUsers(users)
    res.json({ success: true, message: '密码修改成功' })
  } catch (e) {
    res.status(500).json({ error: '修改失败: ' + e.message })
  }
})

// ========== 邮箱 / SMTP 设置 ==========
function requireSystemRole(req, res) {
  const role = req.user?.role
  if (!['system', 'superadmin', 'admin'].includes(role)) {
    res.status(403).json({ success: false, error: '无权限访问邮箱设置' })
    return false
  }
  return true
}

router.get('/mail-config', (req, res) => {
  if (!requireSystemRole(req, res)) return
  res.json({ success: true, config: getMailConfigPublic(), mailEnabled: isMailEnabled() })
})

router.put('/mail-config', async (req, res) => {
  if (!requireSystemRole(req, res)) return
  try {
    const body = req.body || {}
    if (body.host !== undefined && !String(body.host).trim()) {
      return res.status(400).json({ success: false, error: '请填写 SMTP 服务器地址' })
    }
    const port = body.port !== undefined ? parseInt(body.port) : undefined
    if (body.port !== undefined && (!port || port < 1 || port > 65535)) {
      return res.status(400).json({ success: false, error: '端口需在 1-65535 之间' })
    }
    const result = await saveMailConfig({
      host: body.host,
      port: port,
      secure: body.secure,
      user: body.user,
      pass: body.pass,
      from: body.from
    })
    if (!result.success) return res.status(500).json(result)
    res.json({
      success: true,
      verified: result.verified,
      config: result.config,
      message: result.verified ? '配置已保存，SMTP 连接正常' : '配置已保存，但 SMTP 连接失败，请检查账号/密码/端口'
    })
  } catch (e) {
    res.status(500).json({ success: false, error: '保存邮件配置失败: ' + e.message })
  }
})

router.post('/mail-test', async (req, res) => {
  if (!requireSystemRole(req, res)) return
  try {
    const body = req.body || {}
    const result = await testMailConfig({
      to: body.to,
      host: body.host,
      port: body.port,
      secure: body.secure,
      user: body.user,
      pass: body.pass,
      from: body.from
    })
    res.status(result.success ? 200 : 400).json(result)
  } catch (e) {
    res.status(500).json({ success: false, error: '测试失败: ' + e.message })
  }
})

// ========== 数据备份与恢复 ==========
const BACKUP_DIR = path.join(PROJECT_ROOT, 'backups')

function formatBackupSize(bytes) {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

router.get('/backups', (req, res) => {
  try {
    const backups = listBackupsService().map(b => ({
      ...b,
      sizeFormatted: formatBackupSize(b.size)
    }))
    res.json({ success: true, backups })
  } catch (e) {
    res.status(500).json({ error: '获取备份列表失败: ' + e.message })
  }
})

router.post('/backups/create', (req, res) => {
  try {
    const { includeUploads = true } = req.body || {}
    const backup = createBackupService(includeUploads !== false)
    res.json({
      success: true,
      backup: {
        ...backup,
        sizeFormatted: formatBackupSize(backup.size)
      }
    })
  } catch (e) {
    res.status(500).json({ error: '创建备份失败: ' + e.message })
  }
})

router.get('/backups/:filename/download', (req, res) => {
  try {
    const { filename } = req.params
    const filePath = getBackupPath(filename)
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: '备份文件不存在' })
    }
    res.download(filePath, filename, (err) => {
      if (err) {
        res.status(500).json({ error: '下载失败' })
      }
    })
  } catch (e) {
    res.status(500).json({ error: '下载失败: ' + e.message })
  }
})

router.delete('/backups/:filename', (req, res) => {
  try {
    const { filename } = req.params
    const deleted = deleteBackupService(filename)
    if (!deleted) {
      return res.status(404).json({ error: '备份文件不存在' })
    }
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ error: '删除失败: ' + e.message })
  }
})

const backupUploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true })
    cb(null, BACKUP_DIR)
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now()
    cb(null, `restore_${timestamp}_${file.originalname}`)
  }
})
const backupUpload = multer({
  storage: backupUploadStorage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.originalname.endsWith('.zip')) {
      cb(null, true)
    } else {
      cb(new Error('只支持 ZIP 格式的备份文件'))
    }
  }
})

router.post('/backups/restore', backupUpload.single('backup'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请上传备份文件' })
    }
    const result = restoreBackupService(req.file.path)
    try {
      fs.unlinkSync(req.file.path)
    } catch (e) {}
    res.json(result)
  } catch (e) {
    if (req.file) {
      try { fs.unlinkSync(req.file.path) } catch (e2) {}
    }
    res.status(500).json({ error: '恢复失败: ' + e.message })
  }
})

export default router
