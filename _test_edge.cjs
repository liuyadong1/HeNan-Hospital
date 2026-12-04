// 最小验证：用本机 Edge 打开一个政府站点
const { chromium } = require('playwright')

;(async () => {
  const t0 = Date.now()
  const browser = await chromium.launch({ headless: true, channel: 'msedge', args: ['--no-sandbox'] })
  console.log('浏览器启动成功', Date.now() - t0, 'ms')
  const page = await browser.newPage()
  await page.goto('https://zfcg.henan.gov.cn/', { waitUntil: 'commit', timeout: 30000 })
  console.log('页面标题:', await page.title())
  const n = await page.$$eval('a', as => as.length)
  console.log('链接数:', n)
  await browser.close()
  console.log('✅ 本地 Edge 渲染可用')
})().catch(e => { console.error('❌ 失败:', e.message); process.exit(1) })
