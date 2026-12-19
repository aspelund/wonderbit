import { defaultEngine } from '../engines.mjs'

export const engine = process.env.WONDERBIT_ENGINE || defaultEngine
export const checked = process.env.WONDERBIT_CHECK === '1'
