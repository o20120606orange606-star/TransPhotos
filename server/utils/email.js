import nodemailer from 'nodemailer'

let transporter = null

try {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false,
    auth: {
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || ''
    }
  })
} catch (e) {
  console.log('⚠️ 邮件服务未配置，开发模式下验证码将在控制台显示')
}

export async function sendVerificationEmail(to, code) {
  if (!transporter || !process.env.SMTP_USER) {
    console.log(`\n📧 [验证码] ${to}: ${code}\n`)
    return true
  }

  try {
    await transporter.sendMail({
      from: 'TransPhotos <noreply@transphotos.com>',
      to,
      subject: 'TransPhotos 邮箱验证',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; color: white; text-align: center;">
            <h1 style="margin: 0; font-size: 28px;">TransPhotos</h1>
            <p style="margin: 10px 0 0; opacity: 0.9;">航空摄影爱好者社区</p>
          </div>
          <div style="padding: 40px; background: #f8f9fa;">
            <h2 style="margin: 0 0 20px; color: #333;">邮箱验证</h2>
            <p style="margin: 0 0 20px; color: #666; line-height: 1.6;">
              感谢您注册 TransPhotos！请使用以下验证码完成注册：
            </p>
            <div style="background: white; padding: 30px; border-radius: 12px; text-align: center; margin: 20px 0;">
              <div style="font-size: 36px; font-weight: bold; letter-spacing: 10px; color: #667eea;">
                ${code}
              </div>
            </div>
            <p style="margin: 0; color: #999; font-size: 14px; text-align: center;">
              验证码10分钟内有效
            </p>
          </div>
        </div>
      `
    })
    return true
  } catch (error) {
    console.error('邮件发送失败:', error)
    console.log(`📧 [验证码] ${to}: ${code} (开发模式显示)`)
    return true
  }
}
