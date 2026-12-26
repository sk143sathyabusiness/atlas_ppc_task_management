import { addReceipt as add, confirmReceipt as confirm, listReceipts as list } from './engineClient'
export type { Receipt } from './engineClient'

export const addReceipt = add
export const confirmReceipt = confirm
export const listReceipts = list
