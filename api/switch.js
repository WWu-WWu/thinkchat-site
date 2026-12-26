import {isPaused,setPause} from '../lib/storage.js'
import {switchHandler} from '../lib/switch.js'

export const POST=switchHandler(isPaused,setPause)
