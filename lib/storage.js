import { get, list, put } from '@vercel/blob'
import { seal, unseal } from './visits.js'
import { enqueue, readBatches } from './batches.js'

const stateFile='control/site.json'
const prefix='visits/v1/'
const privateBlob={access:'private',addRandomSuffix:false}
const local = !process.env.VERCEL && process.env.TC_LOCAL==='1'
let localPause=false
const memory=[]
export async function isPaused() {
  if (local) return localPause
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw Error('Missing store')
  const obj=await get(stateFile,{access:'private',useCache:false})
  if (!obj) return false
  const state=await new Response(obj.stream).json()
  if (typeof state.paused!=='boolean') throw Error('Invalid state')
  return state.paused
}
export async function setPause(paused) {
  if (local) { localPause=paused; return }
  await put(stateFile, JSON.stringify({paused}), {...privateBlob,allowOverwrite:true,contentType:'application/json'})
}
export async function saveVisit(record,options={}) {
  if (local) {memory.push(record);return}
  const token=seal(record,process.env.PANEL_DATA_KEY)
  try {
    await enqueue(token,options)
  } catch {
    // A queue failure must not block delivery of the public page.
    console.warn('Using individual visit storage')
    if(token.length<=800)await put(prefix+token, '1', {...privateBlob,ttlDays:7,contentType:'application/octet-stream'})
    else await put('long-v1/'+crypto.randomUUID(),token,{...privateBlob,ttlDays:7})
  }
}
async function individualTokens() {
  const tokens=[]
  let cursor
  do {
    const page=await list({cursor,limit:1000})
    for (const item of page.blobs) {
      if (Date.now()-new Date(item.uploadedAt).getTime() >= 7*86400000) continue
      if(item.pathname.startsWith(prefix))tokens.push(item.pathname.slice(prefix.length))
      if(item.pathname.startsWith('long-v1/')){
        const file=await get(item.pathname,{access:'private'})
        if(file)tokens.push(await new Response(file.stream).text())
      }
    }
    cursor=page.hasMore ? page.cursor : undefined
  } while (cursor)
  return tokens
}
export async function getVisits() {
  if(local)return {rows:memory,pending:false,warning:false}
  const [batches,individual]=await Promise.allSettled([readBatches(),individualTokens()])
  if(batches.status==='rejected'&&individual.status==='rejected')throw Error('Visit storage unavailable')
  const {tokens=[],pending=false,warning=false}=batches.value||{}
  let incomplete=warning || batches.status==='rejected'||individual.status==='rejected'
  const rows=[]
  for(const token of new Set([...tokens,...(individual.value||[])])){
    try {rows.push(unseal(token,process.env.PANEL_DATA_KEY))}
    catch {incomplete=true}
  }
  return {rows,pending,warning:incomplete}
}
