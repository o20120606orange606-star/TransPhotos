import nodemailer from 'nodemailer'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const DATA_DIR = path.join(__dirname, '../../data')
const CONFIG_FILE = path.join(DATA_DIR, 'mail_config.json')

function loadEnv() {
  const envPath = path.join(__dirname, '../../.env')
  if (!fs.existsSync(envPath)) return

  const content = fs.readFileSync(envPath, 'utf-8')
  const lines = content.split('\n')
  lines.forEach(line => {
    line = line.trim()
    if (!line || line.startsWith('#')) return
    const eqIdx = line.indexOf('=')
    if (eqIdx < 0) return
    const key = line.substring(0, eqIdx).trim()
    const value = line.substring(eqIdx + 1).trim()
    if (value.startsWith('"') && value.endsWith('"')) {
      process.env[key] = value.slice(1, -1)
    } else {
      process.env[key] = value
    }
  })
}

loadEnv()

function readFileConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return null
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    return raw && typeof raw === 'object' ? raw : null
  } catch (e) {
    console.error('[邮件服务] 读取 mail_config.json 失败:', e.message)
    return null
  }
}

// 后台保存的配置优先，缺失字段回退到 .env
function buildConfig() {
  const f = readFileConfig() || {}
  const pick = (fileVal, envVal) => {
    if (fileVal !== undefined && fileVal !== null && String(fileVal).trim() !== '') return String(fileVal).trim()
    return envVal || ''
  }
  const host = pick(f.host, process.env.MAIL_HOST) || 'smtp.qq.com'
  const port = parseInt(pick(f.port, process.env.MAIL_PORT)) || 465
  let secure = true
  if (typeof f.secure === 'boolean') secure = f.secure
  else if (process.env.MAIL_SECURE !== undefined) secure = process.env.MAIL_SECURE !== 'false'
  const user = pick(f.user, process.env.MAIL_USER)
  const pass = pick(f.pass, process.env.MAIL_PASS)
  const from = pick(f.from, process.env.MAIL_FROM || process.env.MAIL_USER) || user
  return { host, port, secure, user, pass, from }
}

let currentConfig = buildConfig()
let transporter = null
let mailEnabled = false

function createTransporter(cfg) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    // 连接/收发超时：SMTP主机不可达时快速失败，避免请求长时间挂起
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    auth: {
      user: cfg.user,
      pass: cfg.pass
    },
    tls: {
      rejectUnauthorized: false
    }
  })
}

async function initMailer() {
  currentConfig = buildConfig()
  mailEnabled = false
  transporter = null

  if (!currentConfig.user || !currentConfig.pass) {
    console.log('📧 [邮件服务] 未配置SMTP账号，使用开发模式（验证码打印到控制台）')
    return false
  }

  try {
    const tr = createTransporter(currentConfig)
    try {
      await tr.verify()
      transporter = tr
      mailEnabled = true
      console.log(`📧 [邮件服务] SMTP连接成功 (${currentConfig.host}:${currentConfig.port})，邮件服务已启用`)
      return true
    } catch (verifyError) {
      console.error('📧 [邮件服务] SMTP连接失败:', verifyError.message)
      return false
    }
  } catch (err) {
    console.error('📧 [邮件服务] 初始化失败:', err.message)
    return false
  }
}

function isMailEnabled() {
  return mailEnabled === true
}

// 供后台展示的配置（密码只回传是否已设置）
function getMailConfigPublic() {
  return {
    host: currentConfig.host,
    port: currentConfig.port,
    secure: currentConfig.secure,
    user: currentConfig.user,
    from: currentConfig.from,
    passSet: !!currentConfig.pass,
    enabled: mailEnabled === true,
    source: fs.existsSync(CONFIG_FILE) ? 'file' : 'env'
  }
}

function normalizePatch(patch = {}) {
  const next = { ...currentConfig }
  if (patch.host !== undefined) next.host = String(patch.host).trim() || next.host
  if (patch.port !== undefined) next.port = parseInt(patch.port) || next.port
  if (patch.secure !== undefined) next.secure = !!patch.secure
  if (patch.user !== undefined) next.user = String(patch.user).trim()
  if (patch.from !== undefined) next.from = String(patch.from).trim()
  // 密码留空表示保持原密码
  if (patch.pass !== undefined && String(patch.pass).trim() !== '') next.pass = String(patch.pass)
  if (!next.from) next.from = next.user
  return next
}

// 保存配置并立即重连（连接失败不阻塞保存，返回 verified:false 供前端提示）
async function saveMailConfig(patch = {}) {
  const next = normalizePatch(patch)
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = CONFIG_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({
      host: next.host,
      port: next.port,
      secure: next.secure,
      user: next.user,
      pass: next.pass,
      from: next.from
    }, null, 2))
    fs.renameSync(tmp, CONFIG_FILE)
  } catch (e) {
    return { success: false, error: '保存邮件配置失败: ' + e.message }
  }

  const verified = await initMailer()
  return { success: true, verified, config: getMailConfigPublic() }
}

// 测试连接/发送测试邮件（使用传入值或已保存配置），不会抛出异常
async function testMailConfig({ to, host, port, secure, user, pass, from } = {}) {
  const cfg = normalizePatch({ host, port, secure, user, pass, from })
  if (!cfg.user || !cfg.pass) {
    return { success: false, error: '请先填写 SMTP 账号和密码' }
  }
  const tr = createTransporter(cfg)
  try {
    await tr.verify()
  } catch (err) {
    return { success: false, error: 'SMTP 连接失败: ' + err.message }
  }
  if (!to) {
    return { success: true, verified: true, message: 'SMTP 连接成功' }
  }
  try {
    const info = await tr.sendMail({
      from: `"TransPhotos" <${cfg.from}>`,
      to,
      subject: 'TransPhotos SMTP 测试邮件',
      text: '这是一封来自 TransPhotos 后台的测试邮件，收到说明 SMTP 配置可用。',
      html: '<p>这是一封来自 <b>TransPhotos</b> 后台的测试邮件，收到说明 SMTP 配置可用。</p>'
    })
    return { success: true, verified: true, message: '测试邮件已发送到 ' + to, messageId: info.messageId }
  } catch (err) {
    return { success: false, error: '测试邮件发送失败: ' + err.message }
  } finally {
    try { tr.close() } catch {}
  }
}

async function sendMail({ to, subject, html, text }) {
  if (!mailEnabled || !transporter) {
    console.log(`\n📧 [开发模式] 发送邮件到: ${to}`)
    console.log(`📧 主题: ${subject}`)
    return { success: true, devMode: true }
  }

  try {
    const info = await transporter.sendMail({
      from: `"TransPhotos" <${currentConfig.from}>`,
      to,
      subject,
      text: text || html.replace(/<[^>]+>/g, ''),
      html
    })
    console.log(`📧 [邮件发送] 成功发送到 ${to}, messageId: ${info.messageId}`)
    return { success: true, messageId: info.messageId }
  } catch (err) {
    console.error(`📧 [邮件发送] 发送失败 ${to}:`, err.message)
    return { success: false, error: err.message }
  }
}

function sendVerificationCode(to, code) {
  const subject = 'TransPhotos 注册验证码'
  const html = `
    <div style="max-width: 600px; margin: 0 auto; padding: 20px; font-family: Arial, sans-serif;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 24px;">TransPhotos</h1>
        <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0;">邮箱验证码</p>
      </div>
      <div style="background: #f9f9f9; padding: 40px 30px; border-radius: 0 0 12px 12px;">
        <p style="color: #333; font-size: 16px; margin: 0 0 20px 0;">您好！</p>
        <p style="color: #666; margin: 0 0 20px 0;">您正在注册 TransPhotos 账号，验证码为：</p>
        <div style="background: white; border-radius: 8px; padding: 30px; text-align: center; margin: 20px 0; border: 2px dashed #667eea;">
          <span style="font-size: 36px; font-weight: bold; color: #667eea; letter-spacing: 8px;">${code}</span>
        </div>
        <p style="color: #999; font-size: 14px; margin: 0;">
          验证码有效期为 10 分钟。<br>
          如果不是您本人操作，请忽略此邮件。
        </p>
      </div>
      <div style="text-align: center; padding: 20px; color: #aaa; font-size: 12px;">
        © 2026 TransPhotos. All rights reserved.
      </div>
    </div>
  `
  return sendMail({ to, subject, html })
}

function sendEmailChangeCode(to, code) {
  const subject = 'TransPhotos 邮箱修改验证码'
  const html = `
    <div style="max-width: 600px; margin: 0 auto; padding: 20px; font-family: Arial, sans-serif;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 24px;">TransPhotos</h1>
        <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0;">邮箱修改验证码</p>
      </div>
      <div style="background: #f9f9f9; padding: 40px 30px; border-radius: 0 0 12px 12px;">
        <p style="color: #333; font-size: 16px; margin: 0 0 20px 0;">您好！</p>
        <p style="color: #666; margin: 0 0 20px 0;">您正在修改绑定邮箱，验证码为：</p>
        <div style="background: white; border-radius: 8px; padding: 30px; text-align: center; margin: 20px 0; border: 2px dashed #667eea;">
          <span style="font-size: 36px; font-weight: bold; color: #667eea; letter-spacing: 8px;">${code}</span>
        </div>
        <p style="color: #999; font-size: 14px; margin: 0;">
          验证码有效期为 10 分钟。<br>
          如果不是您本人操作，请忽略此邮件。
        </p>
      </div>
      <div style="text-align: center; padding: 20px; color: #aaa; font-size: 12px;">
        © 2026 TransPhotos. All rights reserved.
      </div>
    </div>
  `
  return sendMail({ to, subject, html })
}

export {
  initMailer,
  sendMail,
  sendVerificationCode,
  sendEmailChangeCode,
  mailEnabled,
  isMailEnabled,
  getMailConfigPublic,
  saveMailConfig,
  testMailConfig
}
