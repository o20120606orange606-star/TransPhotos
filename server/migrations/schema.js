import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DATA_DIR = path.join(__dirname, '..', '..', 'data')

/**
 * 数据结构迁移（Schema Migration）
 * ----------------------------------------
 * 作用：当新版本引入了新的配置字段 / 数据字段（例如"用户等级 + 积分"、
 *      "站点自助升级"等），在升级后自动为每个已有记录补齐缺失字段，并设为默认值，
 *      绝不影响用户原有的设置。
 *
 * 用法：新增字段只需在下方 SCHEMA 里加一项，无需再改任何业务代码。每次升级（或服务启动）
 *      都会调用 runSchemaMigration()，只对"缺失"的字段补默认值，已有值保持不动，可安全重复执行。
 *
 * 字段类型支持：number / string / boolean / object / array
 *   - object / array 的默认值会在数组/对象上"深拷贝"后才写入，避免共享引用。
 */
const SCHEMA_VERSION = 2

// @文件 -> 记录内的字段 -> 默认值
export const SCHEMA = [
  {
    // 用户数据：未来上线"等级"与"积分"后，此处自动为存量用户补齐默认值
    file: 'users.json',
    type: 'array',
    fields: [
      { key: 'level', type: 'number', def: 1 },      // 用户等级，默认 1 级
      { key: 'points', type: 'number', def: 0 },     // 用户积分，默认 0 分
      { key: 'permissions', type: 'object', def: {} } // 用户个性化权限，默认空对象
    ]
  },
  {
    // 站点配置：升级相关的状态字段
    file: 'site_config.json',
    type: 'object',
    fields: [
      { key: 'upgrade', type: 'object', def: { lastUpgradeAt: null, lastUpgradeVersion: null } }
    ]
  }
]

function deepClone(v) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(deepClone)
  const out = {}
  for (const k of Object.keys(v)) out[k] = deepClone(v[k])
  return out
}

function applyToRecord(record, fields) {
  const added = []
  for (const f of fields) {
    if (record[f.key] === undefined) {
      record[f.key] = f.type === 'object' || f.type === 'array' ? deepClone(f.def) : f.def
      added.push(f.key)
    }
  }
  return added
}

/**
 * 执行全部数据文件的字段补齐迁移。
 * @returns {{version:number, changed:boolean, summary:object, error?:string}}
 */
export function runSchemaMigration(stage, log) {
  const summary = {}
  let changed = false

  const versionFile = path.join(DATA_DIR, 'schema_version.json')
  let appliedVersion = 0
  try {
    if (fs.existsSync(versionFile)) {
      appliedVersion = JSON.parse(fs.readFileSync(versionFile, 'utf-8')).version || 0
    }
  } catch { appliedVersion = 0 }

  // 记录版本变化，用于日志展示（即使版本未更新，也会做幂等补齐）
  const versionChanged = appliedVersion < SCHEMA_VERSION

  for (const def of SCHEMA) {
    const filePath = path.join(DATA_DIR, def.file)
    let data
    try {
      if (!fs.existsSync(filePath)) {
        // 文件不存在时按默认结构建一个空壳，保证新字段可用
        data = def.type === 'object' ? {} : []
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
        summary[def.file] = { added: def.fields.map(f => f.key), newFile: true }
        changed = true
        if (log) log(`  [迁移] 创建新数据文件 ${def.file}，写入默认字段`)
        continue
      }
      data = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
    } catch (e) {
      summary[def.file] = { error: e.message }
      continue
    }

    let addedFields = []
    if (def.type === 'array' && Array.isArray(data)) {
      let cnt = 0
      for (const item of data) {
        if (item && typeof item === 'object') {
          const a = applyToRecord(item, def.fields)
          if (a.length) { addedFields = a; cnt++ }
        }
      }
      summary[def.file] = { scanned: data.length, touchedRecords: cnt, added: [...new Set(addedFields)] }
    } else if (def.type === 'object' && data && typeof data === 'object') {
      const added = applyToRecord(data, def.fields)
      summary[def.file] = { touchedRecords: added.length ? 1 : 0, added }
    }

    if (summary[def.file]?.added?.length) {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
      changed = true
      if (log) log(`  [迁移] ${def.file}：新增字段 ${summary[def.file].added.join(', ')}`)
    }
  }

  if (changed || versionChanged || appliedVersion < SCHEMA_VERSION) {
    try {
      fs.writeFileSync(versionFile, JSON.stringify({ version: SCHEMA_VERSION, updatedAt: new Date().toISOString() }, null, 2))
    } catch (e) {
      if (log) log(`  [迁移] 版本号写入失败: ${e.message}`)
    }
  }

  if (stage && log && stage !== null) {
    log(`  [迁移] Schema 版本 ${versionChanged ? appliedVersion + ' → ' + SCHEMA_VERSION : SCHEMA_VERSION}，${changed ? '已补齐缺失字段' : '无需变更'}`)
  }

  return { version: SCHEMA_VERSION, changed, summary, appliedVersion }
}