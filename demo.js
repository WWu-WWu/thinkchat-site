const $ = selector => document.querySelector(selector)
const groups = JSON.parse($('#lessons').textContent)
const sections = groups.flatMap(group => group.topics.map((topic,i) => ({
  ...topic, group, number:i+1, path:'#'+group.id+'/'+(i+1)
})))
const fmt = value => String(value).padStart(2,'0')
const src = image => '/assets/ui/'+image.name+'.webp'
let current, position, timer
const content = $('#contents')
const menu = $('#menu')
const search = $('#query')
const viewer = $('#viewer')
const strip = $('#strip')
function openMenu(open) {
  menu.setAttribute('aria-expanded',String(open))
  content.classList.toggle('open',open)
}
menu.onclick = () => openMenu(!content.classList.contains('open'))
function directory() {
  const q = search.value.trim().toLowerCase()
  const nav = $('#chapters')
  nav.replaceChildren()
  let n = 0
  for (const [i,group] of groups.entries()) {
    const matched = sections.filter(t => t.group === group && [t.title,group.title,t.tip,...t.steps].join(' ').toLowerCase().includes(q))
    if (!matched.length) continue
    n += matched.length
    const el = document.createElement('details')
    el.open = Boolean(q) || group === current.group
    if (!q) el.name = 'groups'
    const title = document.createElement('summary')
    const num = document.createElement('span')
    num.textContent = fmt(i+1)
    title.append(num,group.title)
    el.append(title)
    for (const lesson of matched) {
      const link = document.createElement('a')
      link.href = lesson.path
      link.textContent = lesson.title
      if (lesson === current) link.setAttribute('aria-current','page')
      link.onclick = () => { openMenu(false); if (lesson === current) window.scrollTo(0,0) }
      el.append(link)
    }
    nav.append(el)
  }
  $('#total').textContent = q ? (n ? '找到 '+n+' 节' : '没有匹配的教程，换个关键词试试') : groups.length+' 个栏目　/　'+sections.length+' 节教程'
}
search.oninput = directory
function stop() {
  clearInterval(timer)
  timer = null
  $('#play').textContent = '自动播放'
  $('#play').setAttribute('aria-pressed','false')
}
function show(i) {
  const pictures = current.images
  position = (i + pictures.length) % pictures.length
  const picture = pictures[position]
  const photo = $('#photo')
  photo.src = src(picture)
  photo.alt = current.group.title+' · '+(picture.title || current.title)+'，实机截图 '+(position+1)
  $('#counter').textContent = fmt(position+1)+' / '+fmt(pictures.length)
  $('#caption').textContent = picture.instruction || ''
  Array.from(strip.children).forEach((b,j) => b.setAttribute('aria-pressed',String(j===position)))
  const selected = strip.children[position]
  if (selected) strip.scrollLeft = selected.offsetLeft - (strip.clientWidth - selected.offsetWidth)/2
  if (viewer.open) setLarge(false)
}
function step(delta) { stop(); show(position+delta) }
$('#previous').onclick = () => step(-1)
$('#forward').onclick = () => step(1)
$('#play').onclick = () => {
  if (timer) return stop()
  if (position === current.images.length-1) show(0)
  $('#play').textContent = '暂停播放'
  $('#play').setAttribute('aria-pressed','true')
  timer = setInterval(() => {
    if (position < current.images.length-1) show(position+1)
    if (position === current.images.length-1) stop()
  },4200)
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stop() })
function render() {
  stop()
  current = sections.find(t => t.path===location.hash || '#'+t.group.id===location.hash) || sections[0]
  const idx = sections.indexOf(current)
  const group = current.group
  document.title = current.title+' · '+group.title+' · ThinkChat 教程'
  $('#crumb').textContent = group.title+'　 /　 第 '+fmt(current.number)+' 节'
  $('#title').textContent = current.title
  $('#tip').textContent = current.tip
  $('#steps').replaceChildren(...current.steps.map(step => {
    const li = document.createElement('li')
    li.textContent = step
    return li
  }))
  const single = current.images.length===1
  strip.hidden = single
  for (const selector of ['#previous','#forward','#play']) $(selector).hidden = single
  strip.replaceChildren(...current.images.map((img,i) => {
    const item = document.createElement('button')
    const thumb = new Image()
    thumb.src = src(img)
    thumb.alt = ''
    item.append(thumb)
    item.setAttribute('aria-label',img.title || '第 '+(i+1)+' 张')
    item.onclick = () => { stop(); show(i) }
    return item
  }))
  show(0)
  $('#prev-topic').hidden = idx===0
  $('#prev-topic').href = sections[idx-1]?.path || '#'
  const next = sections[idx+1]
  $('#next-topic').href = next?.path || sections[0].path
  $('#next-topic span').textContent = next ? '下一节　'+next.title : '回到第一节'
  directory()
  openMenu(false)
  window.scrollTo(0,0)
  if (!menu.offsetWidth) {
    const active = $('#chapters [aria-current]')
    if (active) content.scrollTop = Math.max(0,active.offsetTop-content.clientHeight/2)
  }
}
function setLarge(full) {
  const large = $('#large')
  large.src = $('#photo').src
  large.alt = $('#photo').alt
  $('#pan').classList.toggle('original',full)
  $('#zoom-mode').textContent = full ? '适应屏幕' : '原始大小'
  if (full) {
    const [x,y] = current.images[position].focus || [50,50]
    const pan = $('#pan')
    pan.scrollLeft = pan.scrollWidth*x/100-pan.clientWidth/2
    pan.scrollTop = pan.scrollHeight*y/100-pan.clientHeight/2
  }
}
$('#preview').onclick = $('#expand').onclick = () => {
  stop()
  viewer.showModal()
  setLarge(false)
}
$('#zoom-mode').onclick = $('#large').onclick = () => setLarge(!$('#pan').classList.contains('original'))
$('#exit').onclick = () => viewer.close()
$('#pan').onclick = event => { if (event.target === $('#pan')) viewer.close() }
$('#copy').onclick = async () => {
  const url = location.origin+'/demo'+current.path
  try {
    await navigator.clipboard.writeText(url)
    $('#copy span').textContent = '已复制'
    setTimeout(()=> { $('#copy span').textContent='复制链接' },1600)
  } catch { window.prompt('本节链接',url) }
}
addEventListener('keydown',e => {
  if (e.target === search || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key==='Escape') openMenu(false)
  if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
    e.preventDefault()
    step(e.key==='ArrowRight' ? 1 : -1)
  }
})
addEventListener('hashchange',render)
render()
