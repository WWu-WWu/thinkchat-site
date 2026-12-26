(() => {
  const ticket = document.querySelector('meta[name="tc-ticket"]')?.content
  if (!ticket) return
  function send(data) {
    fetch('/api/interest', {
      method:'POST', mode:'same-origin', credentials:'omit', referrerPolicy:'no-referrer',
      keepalive:true, redirect:'error',
      headers:{'Content-Type':'application/json', 'X-Thinkchat':'interest'},
      body:JSON.stringify({ticket, ...data})
    }).catch(() => {})
  }

  // site.js may have opened the dialog already when arriving via /#download.
  const dialog = document.getElementById('versions')
  if (dialog) {
    const observer = new MutationObserver(opened)
    function opened() {
      if (!dialog.open) return
      observer.disconnect()
      send({event:'download'})
    }
    observer.observe(dialog, {attributes:true, attributeFilter:['open']})
    opened()
    return
  }

  const guide = document.getElementById('lessons')
  if (!guide) return
  const allowed = new Map()
  for (const group of JSON.parse(guide.textContent)) {
    group.topics.forEach((_, i) => {
      const lesson = group.id + '/' + (i + 1)
      allowed.set('#' + lesson, lesson)
      if (i === 0) allowed.set('#' + group.id, lesson)
    })
  }
  const seen = new Set()
  function noteLesson() {
    const lesson = allowed.get(location.hash)
    if (lesson && seen.size < 69) seen.add(lesson)
  }
  function onVisibility() {
    if (document.hidden) finish()
  }
  function finish() {
    removeEventListener('hashchange', noteLesson)
    removeEventListener('pagehide', finish)
    document.removeEventListener('visibilitychange', onVisibility)
    if (seen.size) send({event:'lessons', lessons:[...seen].sort()})
  }
  noteLesson()
  addEventListener('hashchange', noteLesson)
  addEventListener('pagehide', finish)
  document.addEventListener('visibilitychange', onVisibility)
})()

// Check the same public gate as a new visit. HEAD skips visit logging.
;(() => {
  if (typeof window === 'undefined') return
  let checking = false
  async function checkAvailability() {
    if (document.hidden || checking || !navigator.onLine) return
    checking = true
    try {
      const response = await fetch('/', {
        method: 'HEAD', cache: 'no-store', mode: 'same-origin',
        signal: AbortSignal.timeout(9000),
      })
      if (response.status === 503) {
        document.documentElement.hidden = true
        location.reload()
      }
    } catch {
      // A failed network request alone doesn't establish a pause.
    } finally {
      checking = false
    }
  }
  document.addEventListener('visibilitychange', checkAvailability)
  window.addEventListener('pageshow', event => {
    if (event.persisted) void checkAvailability()
  })
  setInterval(checkAvailability, 25000)
})()

