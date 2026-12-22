// Memoria del telefono finta per il collaudo: stesse funzioni di idb-keyval, in RAM.
export const disk = new Map<string, unknown>()
const copy = <T,>(v: T): T => structuredClone(v)
export const get = async (key: string) => copy(disk.get(key))
export const set = async (key: string, value: unknown) => { disk.set(key, copy(value)) }
export const del = async (key: string) => { disk.delete(key) }
export const update = async (key: string, fn: (old: unknown) => unknown) => { disk.set(key, copy(fn(copy(disk.get(key))))) }
