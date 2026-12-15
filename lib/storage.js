import { get, list, put } from '@vercel/blob'
import { seal, unseal } from './visits.js'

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
export async function saveVisit(record) {
  if (local) {memory.push(record);return}
  // One encrypted index entry per visit. TTL lets Blob clean up even with no traffic.
  const token=seal(record,process.env.PANEL_DATA_KEY)
  await put(prefix+token, '1', {...privateBlob,ttlDays:7,contentType:'application/octet-stream'})
}
export async function getVisits() {
  if (local) return memory
  const visits=[]
  let cursor
  do {
    const page=await list({prefix,cursor,limit:1000})
    for (const item of page.blobs) {
      if (Date.now()-new Date(item.uploadedAt).getTime() >= 7*86400000) continue
      visits.push(unseal(item.pathname.slice(prefix.length),process.env.PANEL_DATA_KEY))
    }
    cursor=page.hasMore ? page.cursor : undefined
  } while (cursor)
  return visits
}
