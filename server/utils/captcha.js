import db from '../database.js'

export function generateCaptcha() {
  const a = Math.floor(Math.random() * 10) + 1
  const b = Math.floor(Math.random() * 10) + 1
  const ops = ['+', '-', '×']
  const op = ops[Math.floor(Math.random() * ops.length)]
  let answer
  switch (op) {
    case '+': answer = a + b; break
    case '-': answer = Math.max(a, b) - Math.min(a, b); break
    case '×': answer = a * b; break
  }

  const id = Math.random().toString(36).substring(2, 15)
  const question = `${op === '-' ? Math.max(a, b) : a} ${op} ${op === '-' ? Math.min(a, b) : b} = ?`
  const expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString()

  db.prepare('INSERT INTO captchas (id, answer, expires_at) VALUES (?, ?, ?)').run(id, answer.toString(), expires_at)

  return { id, answer: question, expires_at }
}

export function verifyCaptcha(id, userAnswer) {
  const captcha = db.prepare('SELECT * FROM captchas WHERE id = ?').get(id)
  if (!captcha) return false
  if (new Date(captcha.expires_at) < new Date()) return false
  if (captcha.answer !== userAnswer.toString()) return false
  db.prepare('DELETE FROM captchas WHERE id = ?').run(id)
  return true
}

export function getCaptchaQuestion(id) {
  const captcha = db.prepare('SELECT * FROM captchas WHERE id = ?').get(id)
  if (!captcha) return null
  const answer = captcha.answer
  return { id, question: answer, expires_at: captcha.expires_at }
}
