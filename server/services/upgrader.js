import { spawn as childSpawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import AdmZip from 'adm-zip'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.join(__dirname, '..', '..')
const DATA_DIR = path.join(PROJECT_ROOT, 'data')
const UPGRADE_TEMP_DIR = path.join(PROJECT_ROOT, '.upgrade_temp')
const UPGRADE_WORK_DIR = path.join(PROJECT_ROOT, '.upgrade')

// 数据目录：升级时保留，只补充缺失字段（通过 schema 迁移）
const DATA_DIRS = ['data', 'uploads']
// dist 需随升级一起覆盖（前端构建产物），node_modules 默认跳过（由宿主 npm install 维护）
const SKIP_TOPS = ['node_modules', '.git', '.trae', '.upgrade_temp', '.upgrade', '.backup_']

const STATUS_FILE = path.join(DATA_DIR, 'upgrade_status.json')

// 允许自动重启（cPanel / 宝塔下若托管进程请设为 false 或留空则由宿主重启）
function allowAutoRestart() {
  const v = process.env.UPGRADE_AUTO_RESTART
  return v === undefined ? true : v === 'true' || v === '1'
}

let running = false // 内存锁，防止同一进程并发执行两次升级

function nowISO() { return new Date().toISOString() }

// 刷新历史快照：任务完成/失败时同步最终状态到 history_<id>.json
function updateHistory(s) {
  try {
    if (!s || !s.id) return
    fs.writeFileSync(path.join(UPGRADE_WORK_DIR, 'history_' + s.id + '.json'), JSON.stringify(s, null, 2))
  } catch { /* 忽略 */ }
}

function readStatus() {
  try {
    if (!fs.existsSync(STATUS_FILE)) return null
    return JSON.parse(fs.readFileSync(STATUS_FILE, 'utf-8'))
  } catch { return null }
}
function writeStatus(s) {
  try {
    const tmp = STATUS_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2))
    fs.renameSync(tmp, STATUS_FILE)
  } catch (e) { /* 忽略写入失败 */ }
}

// ================= 站点开关（直接读写 site_config.json） =================
function setSiteOpen(open, message) {
  const cfgPath = path.join(DATA_DIR, 'site_config.json')
  let cfg = {}
  try { if (fs.existsSync(cfgPath)) cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) } catch {}
  cfg.siteOpen = !!open
  if (message) cfg.closedMessage = message
  const tmp = cfgPath + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2))
  fs.renameSync(tmp, cfgPath)
}

// ================= 日志 =================
function makeLog(s, level, msg) {
  s.log = s.log || []
  s.log.push({ time: nowISO(), level, msg })
  if (s.log.length > 500) s.log = s.log.slice(-500)
  writeStatus(s)
}
function logInfo(s, msg) { makeLog(s, 'info', msg) }
function logWarn(s, msg) { makeLog(s, 'warn', msg) }
function logError(s, msg) { makeLog(s, 'error', msg) }

// ================= 文件工具 =================
function copyDirRecursive(src, dst, opts = {}) {
  const { overwrite = true, preserveData = false, dataDirs = [] } = opts
  if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true })
  const entries = fs.readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name)
    const dstPath = path.join(dst, entry.name)
    if (!overwrite && !preserveData && fs.existsSync(dstPath) && entry.isFile()) continue
    if (entry.isDirectory()) {
      const isData = dataDirs.includes(entry.name)
      if (preserveData && isData) {
        copyDirRecursive(srcPath, dstPath, { overwrite: false, preserveData: true, dataDirs })
      } else {
        if (!fs.existsSync(dstPath)) fs.mkdirSync(dstPath, { recursive: true })
        copyDirRecursive(srcPath, dstPath, { overwrite, preserveData, dataDirs })
      }
    } else if (entry.isFile()) {
      const isInData = dataDirs.some(dd => dstPath.includes(path.sep + dd + path.sep) || dstPath.includes('/' + dd + '/'))
      if (preserveData && isInData && fs.existsSync(dstPath)) continue
      if (!overwrite && fs.existsSync(dstPath)) continue
      fs.mkdirSync(path.dirname(dstPath), { recursive: true })
      fs.copyFileSync(srcPath, dstPath)
    }
  }
}

function rmrf(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
}

function findProjectRoot(extractDir) {
  const entries = fs.readdirSync(extractDir, { withFileTypes: true })
  const dirs = entries.filter(e => e.isDirectory())
  const files = entries.filter(e => e.isFile())
  if (files.some(f => f.name === 'package.json')) return extractDir
  for (const d of dirs) {
    if (fs.existsSync(path.join(extractDir, d.name, 'package.json'))) return path.join(extractDir, d.name)
  }
  if (dirs.length === 1) return path.join(extractDir, dirs[0].name)
  return extractDir
}

// ================= 主要升级流程 =================
async function runUpgradeTask(s, zipPath) {
  const extractDir = path.join(UPGRADE_TEMP_DIR, 'extracted_' + Date.now())
  const backupDir = path.join(PROJECT_ROOT, '.backup_' + Date.now())

  try {
    // 1. 关闭站点
    s.stage = '关闭站点'
    s.progress = 5
    setSiteOpen(false, '网站正在升级维护中，请稍后再试……升级期间如有疑问请联系管理员。')
    logInfo(s, '已关闭网站（维护模式），系统账号仍可登录后台查看进度')
    writeStatus(s)

    // 2. 备份
    s.stage = '备份现有文件'
    s.progress = 12
    logInfo(s, `开始备份现有代码到 .backup_${path.basename(backupDir)} ...`)
    writeStatus(s)
    const backedUp = []
    for (const entry of fs.readdirSync(PROJECT_ROOT, { withFileTypes: true })) {
      if (SKIP_TOPS.includes(entry.name) || entry.name.startsWith('.backup_')) continue
      const srcPath = path.join(PROJECT_ROOT, entry.name)
      if (entry.name.startsWith('.')) continue
      if (!DATA_DIRS.includes(entry.name) && entry.name !== 'logs') {
        const dst = path.join(backupDir, entry.name)
        fs.mkdirSync(path.dirname(dst), { recursive: true })
        fs.cpSync(srcPath, dst, { recursive: true })
        backedUp.push(entry.name)
      }
    }
    s.backupDir = path.relative(PROJECT_ROOT, backupDir)
    logInfo(s, `备份完成（${backedUp.length} 项）：${backedUp.join(', ') || '无'}`)
    writeStatus(s)

    // 3. 解压并核对
    s.stage = '解压升级包'
    s.progress = 25
    fs.mkdirSync(extractDir, { recursive: true })
    const zip = new AdmZip(zipPath)
    zip.extractAllTo(extractDir, true)
    const rootDir = findProjectRoot(extractDir)
    if (!fs.existsSync(path.join(rootDir, 'package.json')) && !fs.existsSync(path.join(rootDir, 'server'))) {
      throw new Error('升级包结构不正确：未在包内找到 package.json 或 server 目录')
    }
    const pkg = (() => {
      try { return JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8')) } catch { return {} }
    })()
    s.packageInfo = { name: pkg.name || '', version: pkg.version || '', file: path.basename(zipPath) }
    logInfo(s, `解压完成，识别到版本：${pkg.version || '未知'}（${path.basename(zipPath)}）`)
    writeStatus(s)

    // 4. 备份用户数据（升级前再做一次明文备份到 backups/）
    s.stage = '备份数据'
    s.progress = 38
    const dataBackupFile = path.join(PROJECT_ROOT, 'backups', 'pre_upgrade_data_' + Date.now() + '.json')
    fs.mkdirSync(path.dirname(dataBackupFile), { recursive: true })
    try {
      const bundled = {}
      for (const f of fs.readdirSync(DATA_DIR)) {
        if (f.endsWith('.json')) {
          try { bundled[f] = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8')) } catch {}
        }
      }
      fs.writeFileSync(dataBackupFile, JSON.stringify(bundled, null, 2))
      logInfo(s, `数据备份完成：${path.relative(PROJECT_ROOT, dataBackupFile)}`)
    } catch (e) {
      logWarn(s, '数据备份失败（不影响升级）：' + e.message)
    }
    writeStatus(s)

    // 5. 应用代码文件（保留 data/、uploads/、logs/，跳过 node_modules 等）
    s.stage = '更新程序文件'
    s.progress = 50
    const results = { overwritten: [], preserved: [], added: [], skipped: [] }
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
      const name = entry.name
      const srcPath = path.join(rootDir, name)
      const dstPath = path.join(PROJECT_ROOT, name)
      if (SKIP_TOPS.includes(name) || name.startsWith('.')) {
        if (name === 'node_modules') results.skipped.push('node_modules/')
        continue
      }
      if (DATA_DIRS.includes(name) && entry.isDirectory()) {
        // 数据目录：保留已有文件，仅补充升级包中新增的文件
        copyDirRecursive(srcPath, dstPath, { overwrite: false, preserveData: true, dataDirs: DATA_DIRS })
        results.preserved.push(name + '/')
        const existing = fs.existsSync(dstPath)
        if (existing) {
          try {
            const srcFiles = fs.readdirSync(srcPath, { recursive: true })
            const added = srcFiles.filter(f => !fs.existsSync(path.join(dstPath, f)))
            results.added.push(...added.map(f => name + '/' + f))
          } catch {}
        } else {
          results.overwritten.push(name + '/')
        }
        continue
      }
      if (name === 'logs') { results.preserved.push('logs/'); continue }
      // 普通代码文件：直接覆盖
      if (fs.existsSync(dstPath)) {
        if (entry.isDirectory()) rmrf(dstPath)
        fs.mkdirSync(path.dirname(dstPath), { recursive: true })
        fs.cpSync(srcPath, dstPath, { recursive: true })
        results.overwritten.push(name + (entry.isDirectory() ? '' : ''))
      } else {
        fs.mkdirSync(path.dirname(dstPath), { recursive: true })
        fs.cpSync(srcPath, dstPath, { recursive: true })
        results.overwritten.push(name + (entry.isDirectory() ? '/' : ''))
      }
    }
    s.progress = 68
    logInfo(s, `程序文件更新完成：更新 ${results.overwritten.length} 项，保留数据 ${results.preserved.length} 项，跳过 ${results.skipped.length} 项`)
    writeStatus(s)

    // 6. 数据结构 / 配置迁移
    s.stage = '数据与配置迁移'
    s.progress = 78
    logInfo(s, '开始运行数据 Schema 迁移（自动补齐新字段默认值，不影响原设置）...')
    writeStatus(s)
    // 注意：不能在当前进程内 import() schema.js —— ESM 模块缓存会命中旧版本，
    // 导致升级包随附的新 schema 不被加载。因此放到“全新子进程”里执行，确保读取最新的 schema.js。
    try {
      const mig = await runMigrationInSubprocess((msg) => logInfo(s, msg))
      s.migration = mig.summary
      logInfo(s, `迁移完成，Schema 版本 ${mig.version}${mig.changed ? '（已补齐缺失字段）' : '（无变更）'}`)
    } catch (e) {
      s.migration = { error: e.message }
      logWarn(s, '数据迁移失败（不影响后续流程，可稍后手动处理）：' + e.message)
    }
    writeStatus(s)

    // 7. 重开站点
    s.stage = '完成'
    s.progress = 92
    setSiteOpen(true, '')
    logInfo(s, '网站已重新开启')
    writeStatus(s)

    // 收尾
    try { if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true }) } catch {}
    rmrf(extractDir)
    rmrf(UPGRADE_TEMP_DIR)

    s.status = 'completed'
    s.results = results
    s.progress = 100
    s.finishedAt = nowISO()
    logInfo(s, '升级成功完成，如需重启服务使新代码生效，可由后台执行（见下方说明）')
    writeStatus(s)
    updateHistory(s)

    // 8. 重启服务（可选）
    if (allowAutoRestart()) {
      s.stage = '重启服务'
      logInfo(s, '已请求自动重启服务，稍后服务将自动以新代码运行 ...')
      writeStatus(s)
      const restarted = requestRestart()
      if (!restarted) logWarn(s, '自动重启失败，请手动重启服务以应用新代码')
      writeStatus(s)
    } else {
      s.restartRequired = true
      logInfo(s, '代码已更新。已禁用自动重启，请手动重启服务以应用新代码。')
      writeStatus(s)
    }

    return s
  } catch (e) {
    s.status = 'failed'
    s.error = e.message
    s.finishedAt = nowISO()
    logError(s, '升级失败：' + e.message)
    // 失败时尽量把网站重新打开，避免用户被锁在维护页
    try { setSiteOpen(true, '') } catch {}
    // 清理临时
    try { if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true }) } catch {}
    rmrf(extractDir)
    updateHistory(s)
    return s
  } finally {
    running = false
  }
}

// 在全新子进程中执行 Schema 迁移，确保读取升级包带来的最新 schema.js（规避 ESM 模块缓存）
function runMigrationInSubprocess(log) {
  return new Promise((resolve, reject) => {
    const schemaPath = path.join(PROJECT_ROOT, 'server', 'migrations', 'schema.js')
    const runner = path.join(UPGRADE_WORK_DIR, 'run_migration_' + Date.now() + '.mjs')
    fs.mkdirSync(UPGRADE_WORK_DIR, { recursive: true })
    const specifier = 'file://' + schemaPath
    fs.writeFileSync(runner, `import { runSchemaMigration } from ${JSON.stringify(specifier)}\n` +
      `const r = runSchemaMigration(false, (msg) => console.log(msg))\n` +
      `console.log('__MIGRATION_RESULT__' + JSON.stringify(r))\n`)
    const proc = childSpawn('node', [runner], { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    proc.stdout.on('data', (d) => {
      out += d
      // 把子进程打出的日志逐行透传到升级日志
      const txt = d.toString()
      txt.split('\n').forEach((line) => {
        const t = line.trim()
        if (t && !t.startsWith('__MIGRATION_RESULT__')) log(t)
      })
    })
    proc.on('error', (e) => { try { fs.rmSync(runner, { force: true }) } catch {}; reject(e) })
    proc.on('close', (code) => {
      try { fs.rmSync(runner, { force: true }) } catch {}
      if (code !== 0) return reject(new Error('数据迁移子进程退出码 ' + code))
      const m = out.match(/__MIGRATION_RESULT__(\{[\s\S]*\})/)
      if (!m) return reject(new Error('无法解析迁移结果'))
      try { resolve(JSON.parse(m[1])) } catch (e) { reject(new Error('迁移结果解析失败: ' + e.message)) }
    })
  })
}

// 请求重启：通过分离的脚本（重新拉起 start.sh 的 stop+start 逻辑）
function requestRestart() {
  try {
    const scriptDir = UPGRADE_WORK_DIR
    fs.mkdirSync(scriptDir, { recursive: true })
    const script = path.join(scriptDir, 'restart.sh')
    fs.writeFileSync(script, `#!/bin/bash\ncd "${PROJECT_ROOT}"\nsleep 2\nif [ -f stop.sh ]; then bash stop.sh 2>/dev/null; fi\nif [ -f start.sh ]; then nohup bash start.sh > logs/restart.log 2>&1 & fi\n`, { mode: 0o755 })
    // 用 setsid 使子进程完全脱离当前进程会话，避免随升级进程退出被终止
    childSpawn('bash', [script], {
      detached: true,
      stdio: 'ignore',
      cwd: PROJECT_ROOT
    }).unref()
    return true
  } catch (e) { return false }
}

// 当前运行/最近一次任务状态
export function getUpgradeStatus() {
  return readStatus()
}
// 任务历史：备份最近的若干条（升级会覆盖 status 文件，故历史存为戳记文件）
export function getUpgradeHistory() {
  const arr = []
  try {
    if (fs.existsSync(UPGRADE_WORK_DIR)) {
      for (const f of fs.readdirSync(UPGRADE_WORK_DIR)) {
        if (f.endsWith('.json') && f.startsWith('history_')) {
          try {
            arr.push(JSON.parse(fs.readFileSync(path.join(UPGRADE_WORK_DIR, f), 'utf-8')))
          } catch {}
        }
      }
    }
  } catch {}
  arr.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''))
  return arr
}

/**
 * 开始一次后台升级。
 * @returns {{ok:boolean, status:string, reason?:string}}
 */
export function startUpgrade(zipPath) {
  const current = readStatus()
  if (running || (current && current.status === 'running')) {
    return { ok: false, status: 'busy', reason: '已有一次升级正在进行中，请等待其完成' }
  }

  const s = {
    id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    status: 'running',
    stage: '准备',
    progress: 2,
    log: [{ time: nowISO(), level: 'info', msg: '升级任务已创建，开始后台处理...' }],
    startedAt: nowISO(),
    finishedAt: null,
    backupDir: null,
    packageInfo: null,
    migration: null,
    results: null,
    error: null,
    zipFile: path.basename(zipPath)
  }
  writeStatus(s)
  // 记录历史
  try {
    fs.mkdirSync(UPGRADE_WORK_DIR, { recursive: true })
    fs.writeFileSync(path.join(UPGRADE_WORK_DIR, 'history_' + s.id + '.json'), JSON.stringify(s, null, 2))
  } catch {}

  running = true
  runUpgradeTask(s, zipPath).catch((e) => {
    s.status = 'failed'
    s.error = e.message
    s.finishedAt = nowISO()
    writeStatus(s)
    running = false
  })
  return { ok: true, status: 'running', id: s.id }
}