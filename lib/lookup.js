import {readFileSync} from 'node:fs'
import {Reader} from 'mmdb-lib'

// Loaded only by authenticated admin requests that need missing country codes.
let database
export function offlineCountry(ip) {
  if(database===undefined) {
    try {
      database=new Reader(readFileSync('data/server-country.mmdb'))
    } catch {
      console.warn('Offline country data unavailable')
      database=null
    }
  }
  try {
    const address=ip.replace(/^::ffff:(?=\d+\.)/i,'')
    return database?.get(address)?.country?.iso_code || ''
  } catch {
    return ''
  }
}
