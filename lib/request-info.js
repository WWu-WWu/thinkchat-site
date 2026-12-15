const direct = '直接或未提供'
const unknown = '未知'
const languages = new Intl.DisplayNames('zh-CN', {type:'language', fallback:'none'})

// Keep only the domain above a known public suffix. Unknown suffixes and
// private hostnames are discarded without DNS lookups or external services.
const suffixes = new Set(`
  com org net edu gov mil int info biz name mobi app dev ai io me cc tv co tech site
  online cloud shop store xyz top club pro news live blog link space work wiki design
  cn hk mo tw jp kr sg vn in au nz uk de fr it nl es pt ru us ca mx br ch se no fi
  dk at be cz pl id my th ph il tr za ar ua eu to ly gg
  com.cn net.cn org.cn gov.cn edu.cn ac.cn mil.cn
  com.hk net.hk org.hk edu.hk gov.hk com.tw net.tw org.tw edu.tw gov.tw com.mo
  co.jp ne.jp or.jp ac.jp go.jp co.kr or.kr ne.kr ac.kr go.kr
  co.uk org.uk ac.uk gov.uk me.uk net.uk co.nz org.nz net.nz govt.nz
  com.au net.au org.au edu.au gov.au com.sg net.sg org.sg edu.sg gov.sg
  co.in net.in org.in ac.in gov.in com.br com.mx com.ar com.tr com.vn
  com.my com.ph co.id co.th co.za co.il
`.trim().split(/\s+/))

function referral(referer, host) {
  if (!/^https?:\/\//i.test(referer)) return direct
  let url
  try { url = new URL(referer) } catch { return direct }
  if (url.username || url.password) return direct
  const name = url.hostname.replace(/\.$/, '')
  const site = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '') || 'thinkchat.site'
  if (name.replace(/^www\./, '') === site.replace(/^www\./, '')) return '站内跳转'
  const labels = name.split('.')
  if (name.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return direct
  const width = suffixes.has(labels.slice(-2).join('.')) ? 2 : 1
  if (!suffixes.has(labels.slice(-width).join('.'))) return direct
  const domain = labels.at(-width - 1)
  // Skip opaque labels, phone-like numbers and hyphenated IP addresses.
  if (!domain || domain.length >= 32 || domain.startsWith('xn--')) return direct
  if (domain.replace(/\D/g, '').length >= 7 || /^\d+(-\d+){3}$/.test(domain)) return direct
  return labels.slice(-width - 1).join('.')
}

function platform(ua) {
  if (/Windows Phone/i.test(ua)) return ['Windows', '手机']
  if (/iPad|Macintosh.*Mobile/i.test(ua)) return ['iOS', '平板']
  if (/iPhone|iPod/i.test(ua)) return ['iOS', '手机']
  const mobile = /\bMobile\b/i.test(ua)
  const tablet = /Tablet|Kindle|Silk\//i.test(ua)
  if (/Android/i.test(ua)) {
    if (/Android TV|Smart-?TV/i.test(ua)) return ['Android', unknown]
    return ['Android', mobile && !tablet ? '手机' : '平板']
  }
  const os = /Windows|Win32|Win64/i.test(ua) ? 'Windows'
    : /Macintosh|Mac OS X/i.test(ua) ? 'macOS'
    : /CrOS|ChromeOS/i.test(ua) ? 'ChromeOS'
    : /Linux/i.test(ua) ? 'Linux' : unknown
  return [os, tablet ? '平板' : mobile ? '手机' : os === unknown ? unknown : '电脑']
}

function preferredLanguage(value) {
  let best = 0, code = ''
  for (const entry of value.split(',')) {
    const match = /^([a-z]{2,3})(?:-[a-z0-9]{1,8})*(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(entry.trim())
    if (!match) continue
    const weight = Number(match[2] ?? 1)
    if (weight > best) {
      best = weight
      code = match[1]
    }
  }
  return code && languages.of(code) || unknown
}

export function requestInfo(req) {
  const h = req.headers || {}
  const header = key => typeof h[key] === 'string' ? h[key] : ''
  const source = referral(header('referer'), header('host'))
  const [os, device] = platform(header('user-agent').slice(0, 512))
  const language = preferredLanguage(header('accept-language'))
  return {source, os, device, language}
}
