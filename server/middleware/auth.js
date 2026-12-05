import jwt from 'jsonwebtoken'
import db from '../database.js'

const JWT_SECRET = process.env.JWT_SECRET || 'transphotos-secret-key-change-in-production'

export function generateToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  )
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET)
  } catch (e) {
    return null
  }
}

export function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) {
    return res.status(401).json({ error: '未登录' })
  }

  const decoded = verifyToken(token)
  if (!decoded) {
    return res.status(401).json({ error: '登录已过期' })
  }

  const user = db.prepare('SELECT id, username, email, role, status, title, avatar FROM users WHERE id = ?').get(decoded.id)
  if (!user || user.status === 'banned') {
    return res.status(403).json({ error: '账户已被禁用' })
  }

  req.user = user
  next()
}

export function adminMiddleware(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'superadmin')) {
    return res.status(403).json({ error: '需要管理员权限' })
  }
  next()
}

export function superAdminMiddleware(req, res, next) {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({ error: '需要超级管理员权限' })
  }
  next()
}
