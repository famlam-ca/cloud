import * as React from "react"

/**
 * `active`, but without blinking: turns on only once `active` has lasted
 * `delayMs`, and then stays on for at least `minMs`. Use it for spinners, as
 * most requests are done before one is worth showing.
 */
export function useDelayedFlag(
  active: boolean,
  { delayMs = 500, minMs = 200 }: { delayMs?: number; minMs?: number } = {},
) {
  const [isOn, setIsOn] = React.useState(false)
  const turnedOnAt = React.useRef(0)

  React.useEffect(() => {
    if (active === isOn) return

    const wait = active
      ? delayMs
      : Math.max(0, turnedOnAt.current + minMs - Date.now())
    const timeout = setTimeout(() => {
      if (active) turnedOnAt.current = Date.now()
      setIsOn(active)
    }, wait)
    return () => clearTimeout(timeout)
  }, [active, delayMs, isOn, minMs])

  return isOn
}
