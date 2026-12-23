import { randomInt } from 'node:crypto'
import { seats, type Seat } from './methodology.js'
export type Actor = Seat | 'chairperson'
export type Aliases = Record<Actor, string>
export function assign(keys = seats): Aliases {
  const pool = Array.from({ length: keys.length }, (_, i) => 'M-' + String(i + 1).padStart(2, '0'))
  return {
    ...Object.fromEntries(keys.map((s) => [s, pool.splice(randomInt(pool.length), 1)[0]])),
    chairperson: 'M-' + String(keys.length + 1).padStart(2, '0'),
  } as Aliases
}
export function resolve(map: Aliases, alias: string) {
  return (Object.keys(map) as Actor[]).find((k) => map[k] === alias)
}
