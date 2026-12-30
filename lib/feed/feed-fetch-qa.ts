/** Opt-in, in-memory feed request measurements. No IDs, URLs, or remote reporting. */
export type FeedRequestMetric = {
  kind: 'initial' | 'nextPage'
  outcome: 'success' | 'failure'
  durationMs: number
}

export interface FeedRequestSummary {
  initialCount: number
  initialP75Ms: number | null
  nextPageCount: number
  nextPageP75Ms: number | null
  failureCount: number
}

function percentile75(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.ceil(sorted.length * 0.75) - 1])
}

export function summarizeFeedRequests(samples: FeedRequestMetric[]): FeedRequestSummary {
  const valid = samples.filter((sample) =>
    Number.isFinite(sample.durationMs) && sample.durationMs >= 0 && sample.durationMs <= 120_000
  )
  const successes = valid.filter((sample) => sample.outcome === 'success')
  return {
    initialCount: successes.filter((sample) => sample.kind === 'initial').length,
    initialP75Ms: percentile75(successes.filter((sample) => sample.kind === 'initial').map((sample) => sample.durationMs)),
    nextPageCount: successes.filter((sample) => sample.kind === 'nextPage').length,
    nextPageP75Ms: percentile75(successes.filter((sample) => sample.kind === 'nextPage').map((sample) => sample.durationMs)),
    failureCount: valid.filter((sample) => sample.outcome === 'failure').length,
  }
}
