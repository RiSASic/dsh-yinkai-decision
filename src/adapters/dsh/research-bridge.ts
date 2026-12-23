import type { Research, Source } from '../../core/evidence-store.js'
type Host = {
  web?: {
    search(
      input: { query: string; maxResults: number },
      signal: AbortSignal,
    ): Promise<{ sources: { url: string; snippet?: string; summary?: string }[] }>
  }
  fs?: {
    resolve(path: string, options: { signal: AbortSignal }): Promise<unknown>
    readText(target: unknown, signal: AbortSignal): Promise<string>
  }
}
export function research(host: Host, files: string[], web: boolean): Research {
  return async (query, signal) => {
    const rows: Source[] = []
    if (web && host.web) {
      try {
        const result = await host.web.search({ query, maxResults: 4 }, signal)
        for (const s of result.sources)
          if (s.snippet || s.summary)
            rows.push({ source: s.url, originalExcerpt: (s.snippet || s.summary!).slice(0, 1600) })
      } catch {
        signal.throwIfAborted()
      }
    }
    if (host.fs)
      for (const path of files) {
        try {
          const target = await host.fs.resolve(path, { signal })
          const data = await host.fs.readText(target, signal)
          if (data) rows.push({ source: path, originalExcerpt: data.slice(0, 3000) })
        } catch {
          signal.throwIfAborted()
        }
      }
    return rows
  }
}
