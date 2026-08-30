const MAX_DEPTH = 3

export function formatArgs(args: unknown[]): string {
  return args.map((arg) => formatValue(arg)).join(' ')
}

export function formatValue(value: unknown): string {
  return format(value, 0, new Set())
}

function format(value: unknown, depth: number, seen: Set<object>): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'

  switch (typeof value) {
    case 'string':
      return depth === 0 ? value : JSON.stringify(value)
    case 'number':
    case 'boolean':
      return String(value)
    case 'bigint':
      return `${value}n`
    case 'symbol':
      return value.toString()
    case 'function':
      return `[Function: ${value.name || 'анонимная'}]`
  }

  const object = value as object
  if (seen.has(object)) return '[Circular]'
  if (value instanceof Error) return `${value.name}: ${value.message}`
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
  }
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[Array]' : '[Object]'

  seen.add(object)
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => format(item, depth + 1, seen)).join(', ')}]`
    }
    if (value instanceof Map) {
      const entries = [...value.entries()].map(
        ([k, v]) => `${format(k, depth + 1, seen)} => ${format(v, depth + 1, seen)}`,
      )
      return `Map(${value.size}) {${entries.length ? ` ${entries.join(', ')} ` : ''}}`
    }
    if (value instanceof Set) {
      const items = [...value].map((item) => format(item, depth + 1, seen))
      return `Set(${value.size}) {${items.length ? ` ${items.join(', ')} ` : ''}}`
    }
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${k}: ${format(v, depth + 1, seen)}`,
    )
    const body = entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`
    return `${constructorPrefix(value)}${body}`
  } finally {
    seen.delete(object)
  }
}

/**
 * Для литералов ({} и Object.create(null)) возвращает пустую строку. Для
 * экземпляров пользовательских классов — имя конструктора с пробелом, чтобы
 * console.log(new Point(1, 2)) не выглядел как безымянный { x: 1, y: 2 }.
 */
function constructorPrefix(value: object): string {
  const proto = Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null
  if (proto === null || proto === Object.prototype) return ''
  const name = proto.constructor?.name
  return name ? `${name} ` : ''
}
