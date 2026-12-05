import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import jwt from 'jsonwebtoken'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DATA_DIR = path.resolve(__dirname, '../../data')
const JWT_SECRET = "transphotos-secret-key-for-development"

function getReqUser(req) {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '')
    if (!token) return null
    const decoded = jwt.verify(token, JWT_SECRET)
    const usersPath = path.join(DATA_DIR, 'users.json')
    const users = JSON.parse(fs.readFileSync(usersPath, 'utf-8'))
    const user = users.find(u => u.id === decoded.id)
    return user || null
  } catch (e) {
    return null
  }
}

function isPrivilegedUser(req) {
  const user = getReqUser(req)
  if (!user) return false
  return user.role === 'superadmin' || user.role === 'system'
}

async function isPrivilegedLogin(req) {
  try {
    if (isPrivilegedUser(req)) return true
    const username = req.body?.username || req.body?.email || ''
    if (!username) return false
    const usersPath = path.join(DATA_DIR, 'users.json')
    const users = JSON.parse(fs.readFileSync(usersPath, 'utf-8'))
    const user = users.find(u => u.username === username || u.email === username)
    if (!user) return false
    return user.role === 'superadmin' || user.role === 'system'
  } catch (e) {
    return false
  }
}

const DEFAULT_CONFIG = {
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

let securityConfig = { ...DEFAULT_CONFIG }

function loadSecurityConfig() {
  try {
    const configPath = path.join(DATA_DIR, 'security_config.json')
    if (fs.existsSync(configPath)) {
      const saved = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
      securityConfig = { ...DEFAULT_CONFIG, ...saved }
      console.log('🛡️  [安全设置] 配置已加载')
    }
  } catch (e) {
    console.error('🛡️  [安全设置] 加载配置失败:', e.message)
    securityConfig = { ...DEFAULT_CONFIG }
  }
  return securityConfig
}

function getSecurityConfig() {
  return securityConfig
}

function getStrictnessMultiplier(strictness) {
  switch (strictness) {
    case 'low': return 2
    case 'high': return 0.5
    case 'custom': return 1 // 自定义模式下直接使用配置值
    case 'medium':
    default: return 1
  }
}

function getRateLimitValue(config, maxKey, windowKey) {
  const rlConfig = config?.rateLimit || {}
  const isCustom = rlConfig.strictness === 'custom'
  const mult = isCustom ? 1 : getStrictnessMultiplier(rlConfig.strictness || 'medium')
  const max = Math.max(1, Math.floor((rlConfig[maxKey] || 100) * mult))
  const windowMs = rlConfig[windowKey] || 900000
  return { max, windowMs }
}

const crawlerUserAgents = [
  /python-requests/i,
  /curl/i,
  /wget/i,
  /scrapy/i,
  /httpx/i,
  /httpclient/i,
  /okhttp/i,
  /go-http-client/i,
  /java/i,
  /ruby/i,
  /php/i,
  /node-fetch/i,
  /axios/i,
  /postman/i,
  /insomnia/i
]

const strictCrawlerUserAgents = [
  ...crawlerUserAgents,
  /bot/i,
  /crawl/i,
  /spider/i,
  /slurp/i,
  /seek/i,
  /archiver/i,
  /extractor/i,
  /scan/i
]

const suspiciousPaths = [
  /\.env$/i,
  /\.git/i,
  /wp-admin/i,
  /wp-login/i,
  /phpmyadmin/i,
  /\.bak$/i,
  /\.sql$/i,
  /\.log$/i,
  /\.swp$/i,
  /config\./i,
  /database\./i,
  /admin\.php/i,
  /login\.php/i,
  /xmlrpc\.php/i,
  /\.DS_Store/i,
  /Thumbs\.db/i
]

const strictSuspiciousPaths = [
  ...suspiciousPaths,
  /\.htaccess/i,
  /\.htpasswd/i,
  /web\.config/i,
  /\.ini$/i,
  /\.conf$/i,
  /\.cfg$/i,
  /\.yml$/i,
  /\.yaml$/i,
  /\.xml$/i,
  /\.json$/i,
  /backup/i,
  /dump/i,
  /debug/i
]

function antiCrawler(req, res, next) {
  const config = getSecurityConfig()
  if (!config.enabled || !config.antiCrawler?.enabled) return next()
  
  const userAgent = req.headers['user-agent'] || ''
  const ip = req.ip || req.connection.remoteAddress
  const strictness = config.antiCrawler.strictness || 'medium'
  const uaList = strictness === 'high' ? strictCrawlerUserAgents : crawlerUserAgents
  const pathList = strictness === 'high' ? strictSuspiciousPaths : suspiciousPaths
  
  if (config.antiCrawler.blockEmptyUA && (!userAgent || userAgent.length < 5)) {
    return res.status(403).json({ error: 'Access denied' })
  }
  
  for (const pattern of uaList) {
    if (pattern.test(userAgent)) {
      console.log(`🛡️  [反爬虫] 拦截可疑UA: ${userAgent} IP: ${ip}`)
      return res.status(403).json({ error: 'Access denied' })
    }
  }
  
  if (config.antiCrawler.blockSuspiciousPaths) {
    const reqPath = req.path
    for (const pattern of pathList) {
      if (pattern.test(reqPath)) {
        console.log(`🛡️  [路径防护] 拦截敏感路径: ${reqPath} IP: ${ip}`)
        return res.status(404).json({ error: 'Not found' })
      }
    }
  }
  
  next()
}

function sanitizeInput(req, res, next) {
  const config = getSecurityConfig()
  if (!config.enabled || !config.xssProtection?.enabled) return next()
  
  const strictness = config.xssProtection.strictness || 'medium'
  
  if (req.body) {
    for (const key in req.body) {
      if (typeof req.body[key] === 'string') {
        let value = req.body[key]
        value = value.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        value = value.replace(/javascript:/gi, '')
        value = value.replace(/on\w+="[^"]*"/gi, '')
        value = value.replace(/on\w+='[^']*'/gi, '')
        if (strictness === 'high') {
          value = value.replace(/<[^>]*>/g, '')
          value = value.replace(/&#x?\w+;/g, '')
        }
        req.body[key] = value
      }
    }
  }
  
  if (req.query) {
    for (const key in req.query) {
      if (typeof req.query[key] === 'string') {
        let value = req.query[key]
        value = value.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        value = value.replace(/javascript:/gi, '')
        if (strictness === 'high') {
          value = value.replace(/<[^>]*>/g, '')
        }
        req.query[key] = value
      }
    }
  }
  
  next()
}

function buildHelmetConfig() {
  const config = getSecurityConfig()
  if (!config.enabled || !config.securityHeaders?.enabled) return null
  const hConfig = {
    xContentTypeOptions: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xDnsPrefetchControl: { allow: false },
    xPoweredBy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
    originAgentCluster: false,
    xDownloadOptions: false,
    xPermittedCrossDomainPolicies: false,
    xXssProtection: false
  }
  
  if (config.securityHeaders.frameguard !== false) {
    hConfig.xFrameOptions = { action: 'deny' }
  }
  
  if (config.securityHeaders.hsts !== false) {
    hConfig.strictTransportSecurity = {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true
    }
  } else {
    hConfig.strictTransportSecurity = false
  }
  
  if (config.securityHeaders.csp !== false) {
    hConfig.contentSecurityPolicy = {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"]
      }
    }
  }
  
  return hConfig
}

let rateLimiters = {}
let helmetMiddleware = null

function rebuildSecurityMiddlewares() {
  const config = getSecurityConfig()
  
  try {
    const hConfig = buildHelmetConfig()
    helmetMiddleware = hConfig ? helmet(hConfig) : null
  } catch (e) {
    console.error('🛡️  [安全设置] 创建Helmet中间件失败:', e.message)
    helmetMiddleware = null
  }
  
  try {
    const rlEnabled = config.enabled && config.rateLimit?.enabled
    
    if (rlEnabled) {
      const apiLimit = getRateLimitValue(config, 'apiMaxRequests', 'apiWindowMs')
      rateLimiters.api = rateLimit({
        windowMs: apiLimit.windowMs,
        max: apiLimit.max,
        message: { error: '请求过于频繁，请稍后再试' },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => {
          if (isPrivilegedUser(req)) return true
          const whitelist = ['/api/health', '/favicon.ico', '/robots.txt', '/api/site-status', '/api/stats/summary']
          return whitelist.includes(req.path)
        }
      })
      
      const authLimit = getRateLimitValue(config, 'authMaxRequests', 'authWindowMs')
      rateLimiters.login = rateLimit({
        windowMs: authLimit.windowMs,
        max: authLimit.max,
        message: { error: '登录尝试过多，请稍后再试' },
        standardHeaders: true,
        legacyHeaders: false,
        skip: async (req) => await isPrivilegedLogin(req)
      })
      
      rateLimiters.register = rateLimit({
        windowMs: authLimit.windowMs,
        max: authLimit.max,
        message: { error: '注册尝试过多，请稍后再试' },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => isPrivilegedUser(req)
      })
      
      const sendCodeLimit = getRateLimitValue(config, 'sendCodeMaxRequests', 'sendCodeWindowMs')
      rateLimiters.sendCode = rateLimit({
        windowMs: sendCodeLimit.windowMs,
        max: sendCodeLimit.max,
        message: { error: '验证码发送过于频繁，请稍后再试' },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => isPrivilegedUser(req)
      })
      
      const uploadLimit = getRateLimitValue(config, 'uploadMaxRequests', 'uploadWindowMs')
      rateLimiters.upload = rateLimit({
        windowMs: uploadLimit.windowMs,
        max: uploadLimit.max,
        message: { error: '上传过于频繁，请稍后再试' },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => isPrivilegedUser(req)
      })
    } else {
      rateLimiters = {}
    }
  } catch (e) {
    console.error('🛡️  [安全设置] 创建速率限制中间件失败:', e.message)
    rateLimiters = {}
  }
}

function setupSecurity(app) {
  loadSecurityConfig()
  rebuildSecurityMiddlewares()
  
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  
  app.use((req, res, next) => {
    if (helmetMiddleware) {
      helmetMiddleware(req, res, next)
    } else {
      next()
    }
  })
  
  app.use(antiCrawler)
  
  app.use(sanitizeInput)
  
  // 已禁用所有速率限制
  // app.use('/api/', (req, res, next) => {
  //   if (rateLimiters.api) {
  //     rateLimiters.api(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // 登录接口不做速率限制
  // app.use('/api/auth/login', (req, res, next) => {
  //   if (rateLimiters.login) {
  //     rateLimiters.login(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // app.use('/api/auth/register', (req, res, next) => {
  //   if (rateLimiters.register) {
  //     rateLimiters.register(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // app.use('/api/auth/send-code', (req, res, next) => {
  //   if (rateLimiters.sendCode) {
  //     rateLimiters.sendCode(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // app.use('/api/user/email/send-code', (req, res, next) => {
  //   if (rateLimiters.sendCode) {
  //     rateLimiters.sendCode(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // app.use('/api/photos', (req, res, next) => {
  //   if (req.method !== 'POST') return next()
  //   if (rateLimiters.upload) {
  //     rateLimiters.upload(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
  
  // app.use('/api/photos/upload', (req, res, next) => {
  //   if (rateLimiters.upload) {
  //     rateLimiters.upload(req, res, next)
  //   } else {
  //     next()
  //   }
  // })
}

function updateSecurityConfig(newConfig) {
  securityConfig = { ...securityConfig, ...newConfig }
  try {
    const configPath = path.join(DATA_DIR, 'security_config.json')
    fs.writeFileSync(configPath, JSON.stringify(securityConfig, null, 2), 'utf-8')
    rebuildSecurityMiddlewares()
    return true
  } catch (e) {
    console.error('🛡️  [安全设置] 保存配置失败:', e.message)
    return false
  }
}

export { setupSecurity, loadSecurityConfig, getSecurityConfig, updateSecurityConfig }
