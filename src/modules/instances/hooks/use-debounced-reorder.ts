"use client"

import * as React from "react"

/**
 * Reorder with an immediate optimistic update and a debounced save.
 *
 * - `apply` updates the cache right away and returns a snapshot to restore if
 *   saving fails. Only the snapshot from the first move of a burst is kept, so
 *   a failed save rolls the whole burst back.
 * - `commit` saves the final order once moves stop for `delay` ms.
 */
export function useDebouncedReorder<TSnapshot>(options: {
  apply: (orderedIds: string[]) => TSnapshot
  commit: (orderedIds: string[], snapshot: TSnapshot) => void
  delay?: number
}) {
  const { delay = 400 } = options

  const optionsRef = React.useRef(options)
  React.useEffect(() => {
    optionsRef.current = options
  })

  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const snapshotRef = React.useRef<{ value: TSnapshot } | null>(null)

  return React.useCallback(
    (orderedIds: string[]) => {
      const snapshot = optionsRef.current.apply(orderedIds)
      snapshotRef.current ??= { value: snapshot }

      if (timerRef.current) clearTimeout(timerRef.current)

      timerRef.current = setTimeout(() => {
        const first = snapshotRef.current
        snapshotRef.current = null
        timerRef.current = null
        if (first) optionsRef.current.commit(orderedIds, first.value)
      }, delay)
    },
    [delay],
  )
}
