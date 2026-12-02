// 通过 SMTP over TLS 发送 HTML 邮件（QQ 邮箱 465 端口）
// 用法： node tools/send_mail.js <configPath> <subject> <htmlPath> <textPath>
import tls from 'node:tls'
import fs from 'node:fs'

const [, , cfgPath, subject, htmlPath, textPath] = process.argv
if (!cfgPath) { console.error('缺少配置路径'); process.exit(2) }

const cfg = {}
for (const line of fs.readFileSync(cfgPath, 'utf8').split(/\r?\n/)) {
  const l = line.trim()
  if (!l || l.startsWith('#')) continue
  const m = l.match(/^([^=]+)=(.*)$/)
  if (m) cfg[m[1].trim()] = m[2].trim()
}

const host = cfg.SMTP_HOST || 'smtp.qq.com'
const port = Number(cfg.SMTP_PORT || 465)
const user = cfg.SMTP_USER
const pass = cfg.SMTP_PASS
const to = (cfg.MAIL_TO || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)

if (!user || !pass || !to.length) { console.error('邮件配置不完整'); process.exit(2) }

const html = fs.readFileSync(htmlPath, 'utf8')
const text = textPath && fs.existsSync(textPath) ? fs.readFileSync(textPath, 'utf8') : ''

const b64 = s => Buffer.from(s, 'utf8').toString('base64')
const chunk = (s, n = 76) => (s.match(new RegExp('.{1,' + n + '}', 'g')) || [s]).join('\r\n')
const encSubject = '=?UTF-8?B?' + b64(subject) + '?='
const domain = user.split('@')[1] || 'qq.com'
const boundary = 'b' + Date.now().toString(36)

const mime = [
  `From: =?UTF-8?B?${b64('招投标监控')}?= <${user}>`,
  `To: ${to.join(', ')}`,
  `Subject: ${encSubject}`,
  `Date: ${new Date().toUTCString()}`,
  `Message-ID: <${Date.now()}@${domain}>`,
  'MIME-Version: 1.0',
  `Content-Type: multipart/alternative; boundary="${boundary}"`,
  '',
  `--${boundary}`,
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  chunk(b64(text || '见 HTML 版本')),
  `--${boundary}`,
  'Content-Type: text/html; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  chunk(b64(html)),
  `--${boundary}--`
].join('\r\n')

function dotStuff(s) {
  return s.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')
}

const sock = tls.connect({ host, port, servername: host, timeout: 30000 }, () => {
  console.log('已连接', host + ':' + port)
})

let buffer = ''
let step = 0
let finished = false

function finish(code, msg) {
  if (finished) return
  finished = true
  try { sock.write('QUIT\r\n') } catch {}
  setTimeout(() => { try { sock.destroy() } catch {}; process.exit(code) }, 300)
}

sock.setEncoding('utf8')
sock.on('data', d => {
  buffer += d
  let idx
  while ((idx = buffer.indexOf('\r\n')) >= 0) {
    const line = buffer.slice(0, idx)
    buffer = buffer.slice(idx + 2)
    const code = line.slice(0, 3)
    const more = line[3] === '-'
    if (more) { console.log('  ' + line); continue }
    console.log('  ' + line)
    if (!/^\d{3}/.test(code)) continue

    if (step === 0 && code === '220') {
      sock.write('EHLO dsh\r\n'); step = 1
    } else if (step === 1 && code === '250') {
      sock.write('AUTH LOGIN\r\n'); step = 2
    } else if (step === 2 && code === '334') {
      sock.write(b64(user) + '\r\n'); step = 3
    } else if (step === 3 && code === '334') {
      sock.write(b64(pass) + '\r\n'); step = 4
    } else if (step === 4 && code === '235') {
      console.log('  认证成功')
      sock.write(`MAIL FROM:<${user}>\r\n`); step = 5
    } else if (step === 5 && code === '250') {
      sock.write(`RCPT TO:<${to[0]}>\r\n`); step = 6
    } else if (step === 6 && code === '250') {
      if (to.length > 1) {
        for (const t of to.slice(1)) sock.write(`RCPT TO:<${t}>\r\n`)
      }
      sock.write('DATA\r\n'); step = 7
    } else if (step === 7 && code === '354') {
      sock.write(dotStuff(mime) + '\r\n.\r\n'); step = 8
    } else if (step === 8 && code === '250') {
      console.log('✅ 邮件已发送 ->', to.join(', '))
      finish(0)
    } else if (code.startsWith('4') || code.startsWith('5')) {
      console.error('❌ SMTP 错误', line)
      finish(3)
    }
  }
})

sock.on('error', e => { console.error('连接错误:', e.message); finish(4) })
sock.on('timeout', () => { console.error('超时'); finish(5) })
