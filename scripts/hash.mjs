// 生成访问码 / 下载码的 SHA-256 摘要，用于 .env 配置
// 用法： node scripts/hash.mjs 你的密码
import { createHash } from 'node:crypto'

const pwd = process.argv[2]
if (!pwd) {
  console.log('用法: node scripts/hash.mjs <密码>')
  process.exit(1)
}
const h = createHash('sha256').update(pwd, 'utf8').digest('hex')
console.log('\n把下面两行写入项目根目录的 .env（本地）或 GitHub Secrets（线上）：\n')
console.log('VITE_SITE_PASS_HASH=' + h)
console.log('VITE_REPORT_CODE_HASH=' + h)
console.log('\n当前密码: ' + pwd)
