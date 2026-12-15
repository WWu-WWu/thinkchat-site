import fs from 'node:fs'
import {pageHtml} from './api/site.js'
const assets=['style.css','features.css','site.js','features.js','demo.js','demo.css','interest.js','panel.js','panel.css','trend.js','trend.css','reports.js','sitemap.xml','robots.txt','assets/night.webp','assets/thinkchat.png']
fs.mkdirSync('public/assets',{recursive:true})
for(const file of assets)fs.copyFileSync(file,'public/'+file)
for(const name of ['index','panel','demo','privacy'])pageHtml(name)
const guide=JSON.parse(fs.readFileSync('guide.json','utf8'))
const images=new Set()
for(const section of guide.flatMap(g=>g.topics)){
  if(!section.images.length||!section.steps.length)throw Error('Missing lesson media or steps')
  for(const {name} of section.images) {
    fs.accessSync('assets/ui/'+name+'.webp')
    images.add(name)
  }
}
console.log(guide.length+' chapters, '+guide.flatMap(g=>g.topics).length+' lessons, '+images.size+' screenshots')
