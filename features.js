const exhibits = [
  ['星图', '选中一颗行星，读一段共同经历。点开原文，还能找到那天的对话。','starmap/3','native-star-close'],
  ['聊天访谈','问一件你还记得的事，点回答里的引用编号，回到聊天里核对细节。','analysis/4','ready-question','interview'],
  ['聊天可视化','看看哪几个词出现得最多，再点一个词，找出用过它的每句话。','visual/6','ready-words','words'],
  ['思维导图','沿着时间长河找到一件事，展开事件卡，看看当时发生了什么。','mindmap/2','ready-map','map'],
  ['小说','选一种文风，先试读第一回。喜欢就继续写，还能从脚注回看原话。','novel/1','ready-novel-style','novel'],
  ['蒸馏','看一看获得授权的聊天样本如何影响模拟回复。对话对象是 AI。','distill/2','ready-persona','persona']
]
const animation = one('#animate')
let chosen = 0
function showScreen(play) {
  const [title, text, hash, stillName, loop] = exhibits[chosen]
  const photo = one('#show-photo')
  animation.hidden = !loop
  animation.setAttribute('aria-pressed', String(play && !!loop))
  animation.textContent = play && loop ? '停止动图' : '播放动图'
  photo.src = '/assets/' + (play && loop ? 'loops/' + loop : 'ui/' + stillName) + '.webp'
  photo.alt = title + '实机界面。' + text
  one('#show-how').href = one('#show-link').href = '/demo#' + hash
}
exhibits.forEach(([title, description], index) => {
  const button = document.createElement('button')
  const summary = document.createElement('span')
  summary.textContent = description
  button.textContent = title
  button.dataset.index = String(index+1).padStart(2,'0')
  button.append(summary)
  button.setAttribute('aria-pressed', String(index === chosen))
  button.addEventListener('click', () => {
    chosen = index
    all('#show-list button').forEach(b => b.setAttribute('aria-pressed', String(b === button)))
    showScreen(!still.matches)
  })
  one('#show-list').append(button)
})
animation.addEventListener('click', () => showScreen(animation.getAttribute('aria-pressed') !== 'true'))
still.addEventListener('change', () => { if (still.matches) showScreen(false) })
