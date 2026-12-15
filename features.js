(() => {
  const root = document.querySelector('.feature-section');
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const list = find('.feature-tabs');
  const tabs = [...list.querySelectorAll('.feature-tab')];
  const mobile = matchMedia('(max-width: 840px)');
  function orient() {
    list.setAttribute('aria-orientation', mobile.matches ? 'horizontal' : 'vertical');
  }
  orient();
  mobile.addEventListener('change', orient);
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      for (const item of tabs) {
        item.setAttribute('aria-selected', String(item === tab));
        item.tabIndex = item === tab ? 0 : -1;
        find('#' + item.getAttribute('aria-controls')).hidden = item !== tab;
      }
    });
    tab.addEventListener('keydown', event => {
      const keys = { Home: 0, End: tabs.length - 1, ArrowRight: i + 1, ArrowLeft: i - 1 };
      if (!mobile.matches) Object.assign(keys, { ArrowDown: i + 1, ArrowUp: i - 1 });
      if (!(event.key in keys)) return;
      event.preventDefault();
      const next = tabs[(keys[event.key] + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  });

  // The same fictional messages appear in the interview, chart and star map.
  const question = find('.feature-question');
  const reply = find('.feature-reply');
  const cite = find('.feature-cite');
  const source = find('.feature-source');
  const story = [
    [question.textContent, reply.textContent, '6 月 14 日', '阿澈', '21:16', '等你忙完，我们去海边看日出吧。'],
    ['去海边的车票是哪天买好的？', '7 月 10 日。你发消息说车票买好了，阿澈就和你约了十七号见。', '7 月 10 日', '我', '19:15', '去海边的车票买好啦！'],
    ['我们最后赶上日出了吗？', '赶上了。7 月 18 日清晨 5 点 07 分，你看到了太阳。过了一分钟，阿澈也回了消息。', '7 月 18 日', '阿澈', '05:08', '还好我们没错过。']
  ];
  let current = 0;
  function showMessage(target, title, message) {
    const label = document.createElement('span');
    label.className = 'feature-meta';
    label.textContent = title;
    target.replaceChildren(label, message);
  }
  function toggleQuote(open) {
    cite.setAttribute('aria-expanded', String(open));
    cite.querySelector('span').textContent = open ? '收起原话' : '查看原话';
    source.hidden = !open;
    if (open) {
      const [, , date, speaker, time, message] = story[current];
      showMessage(source, [speaker, date, time].join('  ·  '), message);
    }
  }
  cite.addEventListener('click', () => toggleQuote(source.hidden));
  find('.feature-next').addEventListener('click', () => {
    current = (current + 1) % story.length;
    toggleQuote(false);
    [question.textContent, reply.textContent] = story[current];
  });

  function enablePicker(group, initial, render) {
    const items = [...group.querySelectorAll('button')];
    function select(active) {
      items.forEach((item, i) => item.setAttribute('aria-pressed', String(i === active)));
      render(active, group.nextElementSibling);
    }
    items.forEach((item, i) => item.addEventListener('click', () => select(i)));
    select(initial);
  }
  const days = [
    [34, '阿澈', '12:30', '我想把日出拍下来'],
    [20, '阿澈', '18:10', '咱俩一人一个背包就够了'],
    [6, '我', '20:02', '上次说的日出别忘了'],
    [5, '阿澈', '23:22', '胶卷还剩几张'],
    [4, '阿澈', '22:03', '你看窗外的月亮'],
    [7, '我', '10:42', '日出的时候叫醒我'],
    [82, ...story[1].slice(3)],
    [6, '我', '21:57', '海边有座白色灯塔'],
    [3, '我', '12:00', '我把日出时间存手机了']
  ];
  const chart = find('.feature-bars');
  const peak = Math.max(...days.map(day => day[0]));
  days.forEach(([count], i) => {
    const bar = document.createElement('button');
    bar.type = 'button';
    bar.className = 'feature-bar';
    bar.setAttribute('aria-label', '7 月 ' + (i + 4) + ' 日，' + count + ' 条消息');
    bar.style.setProperty('--feature-height', (count / peak * 100) + '%');
    bar.textContent = String(i + 4);
    chart.append(bar);
  });
  enablePicker(chart, 6, (i, detail) => {
    const [count, speaker, time, message] = days[i];
    showMessage(detail, '7 月 ' + (i + 4) + ' 日 · ' + count + ' 条消息', speaker + '  ' + time + '　' + message);
  });
  enablePicker(find('.feature-orbit'), 0, (i, detail) => {
    const [, , date, speaker, time, message] = story[i];
    showMessage(detail, [date, time, speaker].join('  ·  '), message);
  });
})();
