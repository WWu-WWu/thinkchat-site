(() => {
  'use strict'

  const series = [['human', '疑似真人'], ['bot', '疑似爬虫'], ['unknown', '未确定']]
  const count = new Intl.NumberFormat('zh-CN')
  const axis = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 2 })
  const pad = n => String(n).padStart(2, '0')
  const date = d => `${d.getMonth() + 1}/${d.getDate()}`
  const time = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`

  function range(start, end) {
    const clock = d => time(d) + (d.getSeconds() || d.getMilliseconds() ? ':' + pad(d.getSeconds()) : '')
      + (d.getMilliseconds() ? '.' + String(d.getMilliseconds()).padStart(3, '0') : '')
    const nextDay = start.toDateString() !== end.toDateString()
    return `${date(start)} ${clock(start)} – ${nextDay ? date(end) + ' ' : ''}${clock(end)}`
  }

  function part(parent, name, text = '') {
    const node = document.createElement('span')
    node.className = 'tc-trend-' + name
    node.textContent = text
    parent.append(node)
    return node
  }

  // Choose whole-number grid intervals, including for very low traffic.
  function scale(peak) {
    const unit = 10 ** Math.max(0, Math.floor(Math.log10(peak / 5)))
    const step = [1, 2, 2.5, 5, 10].map(n => n * unit).find(n => Number.isInteger(n) && n * 5 >= peak)
    return { step, top: step * Math.max(2, Math.ceil(peak / step)) }
  }

  function addTicks(plot, periods) {
    // Only the interior buckets are guaranteed to cover a full interval.
    const anchor = periods[1].start
    const interval = periods[1].end - anchor
    const daily = interval > 3600000
    const stride = interval === 3600000 ? [6, 4, 2] : [3, 2, 1]
    const offset = Math.floor((anchor.getHours() * 60 + anchor.getMinutes()) * 60000 / interval)
    let days = 0
    periods.forEach(({ start }, i) => {
      let small, medium
      if (daily) {
        if (i ? date(start) === date(periods[i - 1].start) : time(start) !== '00:00') return
        small = days++ % 2 === 0
        medium = true
      } else {
        // Space ticks by elapsed intervals, including across clock changes.
        const slot = offset + i - 1
        if ((!i && anchor - start !== interval) || slot % stride[2]) return
        small = slot % stride[0] === 0
        medium = slot % stride[1] === 0
      }
      const tick = part(plot, 'tick', daily ? date(start) : time(start))
      tick.classList.toggle('tc-trend-small', small)
      tick.classList.toggle('tc-trend-medium', medium)
      tick.style.setProperty('--at', (i + .5) * 100 / periods.length + '%')
    })
  }

  window.drawTrend = (container, buckets, onSelect) => {
    const root = document.createElement('div')
    root.className = 'tc-trend'
    const periods = buckets.map(({ start, end, all, human, bot, unknown }) =>
      ({ start: new Date(start), end: new Date(end), all, human, bot, unknown }))
    const peak = Math.max(0, ...periods.map(p => p.all))
    const { step, top } = scale(peak)
    const labels = part(root, 'scale')
    const plot = part(root, 'plot')
    labels.setAttribute('aria-hidden', 'true')
    for (let n = top; n >= 0; n -= step) {
      part(labels, 'value', peak || !n ? axis.format(n) : '')
      const rule = part(plot, 'rule')
      if (n) rule.style.bottom = n * 100 / top + '%'
      else rule.classList.add('tc-trend-base')
    }
    if (periods.length > 1) addTicks(plot, periods)
    if (!peak) {
      plot.setAttribute('role', 'img')
      plot.setAttribute('aria-label', '这段时间暂无请求')
      part(plot, 'empty', '这段时间暂无请求')
      container.replaceChildren(root)
      return
    }

    const lanes = periods.map(p => {
      const lane = part(plot, 'lane')
      if (p.all) {
        const stack = part(lane, 'stack')
        stack.style.height = p.all * 100 / top + '%'
        for (const [key] of series) {
          if (p[key]) part(stack, key).style.flexGrow = p[key]
        }
      }
      return lane
    })

    const tip = part(plot, 'tip')
    const heading = part(tip, 'heading')
    const stamp = part(heading, 'stamp')
    const total = part(heading, 'total')
    const values = series.map(([key, label]) => {
      const row = part(tip, 'row')
      part(row, key, label)
      return part(row, 'number')
    })

    // A single tab stop lets keyboard and screen reader users inspect every period.
    const selectable = typeof onSelect === 'function'
    plot.tabIndex = 0
    plot.setAttribute('role', 'slider')
    plot.setAttribute('aria-label', '访问时段，按左右方向键查看请求数' + (selectable ? '，回车选择或取消时段' : ''))
    plot.setAttribute('aria-valuemin', '1')
    plot.setAttribute('aria-valuemax', periods.length)
    let current = periods.length - 1
    let pinned = false
    let selected = -1

    function show(index) {
      lanes[current].classList.remove('is-current')
      current = index
      lanes[index].classList.add('is-current')
      const p = periods[index]
      stamp.textContent = range(p.start, p.end)
      total.textContent = '总请求 ' + count.format(p.all)
      const details = series.map(([key, label], i) => {
        values[i].textContent = count.format(p[key])
        return label + ' ' + values[i].textContent
      })
      if (index === selected) details.push('已选择')
      plot.setAttribute('aria-valuenow', index + 1)
      plot.setAttribute('aria-valuetext', [stamp.textContent, total.textContent, ...details].join('，'))
      tip.style.setProperty('--at', (index + .5) * 100 / periods.length + '%')
      tip.classList.toggle('is-left', index >= periods.length / 2)
      tip.classList.toggle('is-low', p.all > top / 2)
      tip.hidden = false
    }

    function hide() {
      pinned = false
      lanes[current].classList.remove('is-current')
      tip.hidden = true
    }

    function activate(index) {
      const cancel = selectable ? selected === index : pinned && current === index
      if (selectable) {
        lanes[selected]?.classList.remove('is-selected')
        selected = cancel ? -1 : index
        lanes[selected]?.classList.add('is-selected')
      }
      plot.focus({ preventScroll: true })
      pinned = true
      show(index)
      if (cancel) hide()
      if (selectable) onSelect(cancel ? null : buckets[index])
    }

    lanes.forEach((lane, i) => {
      lane.onpointerenter = event => {
        if (!pinned && event.pointerType !== 'touch') show(i)
      }
      lane.onclick = () => activate(i)
    })
    // Let a finger scrub across narrow bars while preserving normal vertical scrolling.
    let touchX = 0
    plot.onpointerdown = event => { touchX = event.clientX }
    plot.onpointermove = event => {
      if (event.pointerType !== 'touch' || !event.isPrimary || !event.buttons) return
      if (!plot.hasPointerCapture(event.pointerId) && Math.abs(event.clientX - touchX) < 4) return
      const lane = document.elementFromPoint(event.clientX, event.clientY)
      const i = lanes.indexOf(lane)
      if (i < 0 || i === current && !tip.hidden) return
      plot.setPointerCapture(event.pointerId)
      plot.focus({ preventScroll: true })
      pinned = true
      show(i)
    }
    plot.onpointerleave = () => { if (!pinned && !plot.matches(':focus-visible')) hide() }
    plot.onfocus = () => { if (plot.matches(':focus-visible')) show(current) }
    plot.onblur = hide
    plot.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const actions = { ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1,
        ArrowUp: current + 1, Home: 0, End: periods.length - 1 }
      if (event.key === 'Escape') return hide()
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!event.repeat) activate(current)
        return
      }
      if (!Object.hasOwn(actions, event.key)) return
      event.preventDefault()
      show(Math.max(0, Math.min(actions[event.key], periods.length - 1)))
    }
    show(current)
    hide()
    container.replaceChildren(root)
  }
})()
