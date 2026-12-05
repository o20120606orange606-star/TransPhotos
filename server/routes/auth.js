import express from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import db from '../database.js'
import { generateToken, authMiddleware } from '../middleware/auth.js'
import { sendVerificationEmail } from '../utils/email.js'
import { generateCaptcha, verifyCaptcha } from '../utils/captcha.js'

const router = express.Router()

router.post('/captcha', (req, res) => {
  const { id, answer, expires_at } = generateCaptcha()
  res.json({
    success: true,
    captcha: { id, expires_at, question: answer.replace(/\d/g, '?') }
  })
})

router.post('/send-code', async (req, res) => {
  const { email, captcha_id, captcha_answer } = req.body

  if (!email || !captcha_id || !captcha_answer) {
    return res.status(400).json({ error: '请填写完整信息' })
  }

  if (!verifyCaptcha(captcha_id, captcha_answer)) {
    return res.status(400).json({ error: '人机验证失败' })
  }

  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existingUser) {
    return res.status(400).json({ error: '该邮箱已被注册' })
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString()
  const expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString()

  db.prepare('DELETE FROM verification_codes WHERE email = ?').run(email)
  db.prepare('INSERT INTO verification_codes (email, code, expires_at) VALUES (?, ?, ?)').run(email, code, expires_at)

  try {
    await sendVerificationEmail(email, code)
    res.json({ success: true, message: '验证码已发送到邮箱' })
  } catch (e) {
    console.error('邮件发送失败:', e)
    res.json({ success: true, message: '验证码: ' + code + ' (开发模式显示)' })
  }
})

router.post('/register', (req, res) => {
  const { username, email, password, code } = req.body

  if (!username || !email || !password || !code) {
    return res.status(400).json({ error: '请填写完整信息' })
  }

  if (username.length < 3) return res.status(400).json({ error: '用户名至少3个字符' })
  if (password.length < 6) return res.status(400).json({ error: '密码至少6个字符' })

  const verification = db.prepare('SELECT * FROM verification_codes WHERE email = ? ORDER BY id DESC LIMIT 1').get(email)
  if (!verification || verification.code !== code) {
    return res.status(400).json({ error: '验证码错误' })
  }

  if (new Date(verification.expires_at) < new Date()) {
    return res.status(400).json({ error: '验证码已过期' })
  }

  const existingUsername = db.prepare('SELECT id FROM users WHERE username = ?').get(username)
  if (existingUsername) {
    return res.status(400).json({ error: '用户名已存在' })
  }

  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existingEmail) {
    return res.status(400).json({ error: '邮箱已被注册' })
  }

  const hashedPassword = bcrypt.hashSync(password, 10)
  const result = db.prepare('INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)').run(
    username, email, hashedPassword, 'user'
  )

  const user = db.prepare('SELECT id, username, email, role, title FROM users WHERE id = ?').get(result.lastInsertRowid)
  const token = generateToken(user)

  db.prepare('DELETE FROM verification_codes WHERE email = ?').run(email)

  res.json({ success: true, token, user })
})

router.post('/login', (req, res) => {
  const { username, password, captcha_id, captcha_answer } = req.body

  if (!username || !password || !captcha_id || !captcha_answer) {
    return res.status(400).json({ error: '请填写完整信息' })
  }

  if (!verifyCaptcha(captcha_id, captcha_answer)) {
    return res.status(400).json({ error: '人机验证失败' })
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(username, username)
  if (!user) {
    return res.status(401).json({ error: '用户名或密码错误' })
  }

  if (user.status === 'banned') {
    return res.status(403).json({ error: '账户已被禁用' })
  }

  if (!bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: '用户名或密码错误' })
  }

  const token = generateToken(user)
  res.json({
    success: true,
    token,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      title: user.title,
      avatar: user.avatar
    }
  })
})

router.get('/me', authMiddleware, (req, res) => {
  res.json({ success: true, user: req.user })
})

router.post('/logout', (req, res) => {
  res.json({ success: true })
})

export default router
