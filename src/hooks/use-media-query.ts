import * as React from "react"

/**
 * `false` on the server and during hydration; components mounted later on
 * the client get the real value on their first render (no desktop-then-mobile
 * flash when a responsive dialog mounts).
 */
function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const result = matchMedia(query)
      result.addEventListener("change", onChange)
      return () => result.removeEventListener("change", onChange)
    },
    [query],
  )

  return React.useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  )
}

const BREAKPOINTS = {
  "2xl": 1536,
  lg: 1024,
  md: 768,
  sm: 640,
  xl: 1280,
} as const

export type Breakpoint = keyof typeof BREAKPOINTS

export function useIsBreakpoint(
  breakpoint: Breakpoint | number = "md",
): boolean {
  const px =
    typeof breakpoint === "number" ? breakpoint : BREAKPOINTS[breakpoint]
  return useMediaQuery(`(max-width: ${px - 1}px)`)
}
