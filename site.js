const one = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const mast = one('.mast')
const hero = one('.hero')
const menu = one('#nav-toggle')
const links = all('#navigation a')
const sections = links.map(link => one(link.hash))

function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open))
  menu.setAttribute('aria-label', open ? '收起导航' : '展开导航')
  mast.classList.toggle('menu', open)
  if (open) (one('#navigation [aria-current]') ?? links[0]).focus()
}
menu.addEventListener('click', () => toggleMenu(!mast.classList.contains('menu')))
mast.addEventListener('focusout', event => {
  if (!mast.contains(event.relatedTarget)) toggleMenu(false)
})
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && mast.classList.contains('menu')) {
    toggleMenu(false)
    menu.focus()
  }
})

function markSection() {
  mast.classList.toggle('scrolled', scrollY > 30)
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4
  let index = 0
  sections.forEach((section, i) => {
    if (section.getBoundingClientRect().top <= innerHeight * .36 || atEnd) index = i
  })
  links.forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  })
}
addEventListener('scroll', markSection, { passive: true })
addEventListener('resize', markSection)
markSection()

const stars = all('.star')
let memory = 0
function recall(index) {
  memory = (index + stars.length) % stars.length
  stars.forEach((star, i) => star.setAttribute('aria-pressed', String(i === memory)))
  one('#current').textContent = String(memory + 1).padStart(2, '0')
  const selected = stars[memory]
  one('#memory-text').textContent = [
    '第' + (memory + 1) + '段回忆', selected.getAttribute('aria-label'),
    selected.querySelector('.note span').textContent
  ].join('。')
  one('.story-controls').style.setProperty('--progress', (memory + 1) / stars.length * 100 + '%')
}
stars.forEach((star, index) => {
  star.addEventListener('click', () => recall(index))
  star.addEventListener('keydown', event => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    recall(index + (event.key === 'ArrowRight' ? 1 : -1))
    stars[memory].focus()
  })
})
one('.prev').addEventListener('click', () => recall(memory - 1))
one('.next').addEventListener('click', () => recall(memory + 1))

// Filtered surf, generated on this device only after an explicit click.
const sound = one('#sound')
let audio
function makeShore() {
  const context = new AudioContext()
  const buffer = context.createBuffer(2, 8 * context.sampleRate, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let j = 0; j < samples.length; j++) samples[j] = Math.random() * 2 - 1
  }
  for (const [rate, frequency, volume] of [[.135, 485, .23], [.081, 170, .35], [.177, 2050, .035]]) {
    const waves = context.createBufferSource()
    waves.buffer = buffer
    waves.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = frequency
    filter.Q.value = .3
    const gain = context.createGain()
    gain.gain.value = volume
    const cycle = context.createOscillator()
    cycle.frequency.value = rate
    const depth = context.createGain()
    depth.gain.value = volume * .74
    cycle.connect(depth).connect(gain.gain)
    waves.connect(filter).connect(gain).connect(context.destination)
    cycle.start()
    waves.start(0, Math.random() * 6)
  }
  return context
}
if (!window.AudioContext) sound.hidden = true
sound.addEventListener('click', async () => {
  audio ??= makeShore()
  const enable = sound.getAttribute('aria-pressed') === 'false'
  if (enable) await audio.resume()
  else await audio.suspend()
  sound.setAttribute('aria-pressed', String(enable))
  sound.setAttribute('aria-label', enable ? '暂停海浪声' : '播放海浪声')
  one('#sound-state').textContent = enable ? '海浪声 · 开' : '海浪声'
})

const movie = one('#film')
const versions = one('#versions')
const player = movie.querySelector('video')
// Add only approved, public GitHub Release assets. Never link draft installers.
const releaseFiles = { x64: null, arm64: null }
for (const [arch, file] of Object.entries(releaseFiles)) {
  if (!file) continue
  const link = document.createElement('a')
  link.href = 'https://github.com/WWu-WWu/thinkchat-site/releases/download/' +
    encodeURIComponent(file.tag) + '/' + encodeURIComponent(file.name)
  link.textContent = '下载 ' + arch.toUpperCase() + ' 安装包'
  one('#' + arch).append(link)
  one('.get span').textContent = '下载中心'
  one('.get use').setAttribute('href', '#download')
  one('#release-state').textContent = '请选择适合你电脑的版本。标有下载链接的版本已开放。'
}
all('[data-versions]').forEach(button => button.addEventListener('click', () => versions.showModal()))
all('[data-film]').forEach(button => button.addEventListener('click', () => {
  if (versions.open) versions.close()
  audio?.suspend()
  movie.showModal()
  player.play().catch(() => { /* Native video controls remain available. */ })
}))
movie.addEventListener('close', () => {
  player.pause()
  if (sound.getAttribute('aria-pressed') === 'true') audio?.resume()
})
for (const dialog of [movie, versions]) dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const bounds = dialog.getBoundingClientRect()
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close()
})

// Only render glints when the night sky is visible. The painting stays still.
const canvas = one('#glints')
const ctx = canvas.getContext('2d')
const still = matchMedia('(prefers-reduced-motion: reduce)')
let visible = false
let frame = 0
let previous = 0
let pointerX = 0
let pointerY = 0
let shiftX = 0
let shiftY = 0
const grains = Array.from({ length: 112 }, () => ({
  x: Math.random(), y: Math.random() * .59, r: .35 + Math.random() * 1.12,
  phase: Math.random() * 6.28, speed: .5 + Math.random() * 1.5
}))
function fitCanvas() {
  const ratio = Math.min(1.5, devicePixelRatio)
  canvas.width = hero.clientWidth * ratio
  canvas.height = hero.clientHeight * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}
function glimmer(t) {
  frame = requestAnimationFrame(glimmer)
  if (t - previous < 40) return
  previous = t
  const width = hero.clientWidth
  const height = hero.clientHeight
  shiftX += (pointerX - shiftX) * .12
  shiftY += (pointerY - shiftY) * .12
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#fbfbff'
  for (const star of grains) {
    ctx.globalAlpha = .39 + .37 * Math.cos(star.phase + t * .001 * star.speed)
    ctx.beginPath()
    ctx.arc(star.x * width + star.r * shiftX, star.y * height + star.r * shiftY, star.r, 0, Math.PI * 2)
    ctx.fill()
  }
}
function updateSky() {
  cancelAnimationFrame(frame)
  if (visible && !still.matches && !document.hidden) {
    fitCanvas()
    frame = requestAnimationFrame(glimmer)
  } else ctx.clearRect(0, 0, canvas.width, canvas.height)
}
hero.addEventListener('pointermove', event => {
  pointerX = 12 * (event.clientX / innerWidth - .5)
  pointerY = 12 * (event.clientY / innerHeight - .5)
}, { passive: true })
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  updateSky()
}).observe(hero)
new ResizeObserver(fitCanvas).observe(hero)
still.addEventListener('change', updateSky)
document.addEventListener('visibilitychange', updateSky)
