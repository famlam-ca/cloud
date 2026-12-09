"use client"

import { cn } from "cn"
import type * as GeoJSON from "geojson"
import "maplibre-gl/dist/maplibre-gl.css"
import { Loader2, Locate, Maximize, Minus, Plus, X } from "lucide-react"
import type * as MapLibreGL from "maplibre-gl"
import type { MarkerOptions, PopupOptions } from "maplibre-gl"
import {
  type ReactNode,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"

type MapLibreModule = typeof MapLibreGL

let maplibrePromise: Promise<MapLibreModule> | null = null

function loadMapLibre() {
  maplibrePromise ??= import("maplibre-gl")
    .then((lib) => {
      if (!lib.getWorkerUrl()) {
        lib.setWorkerUrl(
          `https://unpkg.com/maplibre-gl@${lib.getVersion()}/dist/maplibre-gl-worker.mjs`,
        )
      }
      return lib
    })
    .catch((error) => {
      maplibrePromise = null
      throw error
    })
  return maplibrePromise
}

if (typeof window !== "undefined") loadMapLibre().catch(() => {})

const defaultStyles = {
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
}

// A tile-less, dependency-free style with a transparent background. Use it for
// data visualizations (choropleths, world arcs, dot maps) where you draw your
// own layers and don't need a street basemap. The easiest way to opt in is the
// `blank` prop:
//   <Map blank>...</Map>
// The transparent background lets the themed container show through.
const blankMapStyle: MapLibreGL.StyleSpecification = {
  layers: [
    {
      id: "background",
      paint: { "background-color": "rgba(0, 0, 0, 0)" },
      type: "background",
    },
  ],
  sources: {},
  version: 8,
}

// On a globe the background only covers the sphere, so a neutral tint gives it
// a visible edge in both themes.
const blankGlobeStyle: MapLibreGL.StyleSpecification = {
  ...blankMapStyle,
  layers: [
    {
      id: "background",
      paint: { "background-color": "rgba(128, 128, 128, 0.12)" },
      type: "background",
    },
  ],
  projection: { type: "globe" },
}

// Prevent equivalent inline style objects from triggering a full map style reload.
function useStableValue<T>(value: T): T {
  const key = useMemo(() => JSON.stringify(value) ?? "", [value])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => value, [key])
}

function mergeHoverPaint<T extends Record<string, unknown>>(
  paint: T,
  hoverPaint: T | undefined,
): T {
  if (!hoverPaint) return paint
  const merged: Record<string, unknown> = { ...paint }
  for (const [key, hoverValue] of Object.entries(hoverPaint)) {
    if (hoverValue === undefined) continue
    const baseValue = merged[key]
    merged[key] =
      baseValue === undefined
        ? hoverValue
        : [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            hoverValue,
            baseValue,
          ]
  }
  return merged as T
}

type Theme = "light" | "dark"

// Check the document for an explicit theme (works with next-themes, etc.).
// Covers both `attribute="class"` (the default) and `attribute="data-theme"`.
function getDocumentTheme(): Theme | null {
  if (typeof document === "undefined") return null
  const root = document.documentElement
  if (root.classList.contains("dark")) return "dark"
  if (root.classList.contains("light")) return "light"
  const dataTheme = root.dataset.theme
  if (dataTheme === "dark" || dataTheme === "light") return dataTheme
  return null
}

// Get system preference
function getSystemTheme(): Theme {
  if (typeof window === "undefined") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"
}

function useResolvedTheme(themeProp?: "light" | "dark"): Theme {
  const [detectedTheme, setDetectedTheme] = useState<Theme>(
    () => getDocumentTheme() ?? getSystemTheme(),
  )

  useEffect(() => {
    if (themeProp) return // Skip detection if theme is provided via prop

    // Watch for document theme changes (e.g., next-themes toggling the class
    // or the data-theme attribute).
    const observer = new MutationObserver(() => {
      const docTheme = getDocumentTheme()
      if (docTheme) {
        setDetectedTheme(docTheme)
      }
    })
    observer.observe(document.documentElement, {
      attributeFilter: ["class", "data-theme"],
      attributes: true,
    })

    // Also watch for system preference changes
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleSystemChange = (e: MediaQueryListEvent) => {
      // Only use system preference if no document class is set
      if (!getDocumentTheme()) {
        setDetectedTheme(e.matches ? "dark" : "light")
      }
    }
    mediaQuery.addEventListener("change", handleSystemChange)

    return () => {
      observer.disconnect()
      mediaQuery.removeEventListener("change", handleSystemChange)
    }
  }, [themeProp])

  return themeProp ?? detectedTheme
}

type MapContextValue = {
  isLoaded: boolean
  map: MapLibreGL.Map | null
  mapLib: MapLibreModule | null
  resolvedTheme: Theme
}

const MapContext = createContext<MapContextValue | null>(null)

function useMap() {
  const context = useContext(MapContext)
  if (!context) {
    throw new Error("useMap must be used within a Map component")
  }
  return context
}

function useMapLib() {
  const { mapLib } = useMap()
  if (!mapLib) {
    throw new Error("useMapLib must be used within a Map component")
  }
  return mapLib
}

/** Map viewport state */
type MapViewport = {
  /** Bearing (rotation) in degrees */
  bearing: number
  /** Center coordinates [longitude, latitude] */
  center: [number, number]
  /** Pitch (tilt) in degrees */
  pitch: number
  /** Zoom level */
  zoom: number
}

type MapStyleOption = string | MapLibreGL.StyleSpecification

type MapRef = MapLibreGL.Map

type MapProps = {
  /**
   * Use a transparent, tile-less basemap instead of the default Carto street
   * basemap — a blank canvas. Used alone it renders nothing; add your own
   * layers on top (`<MapGeoJSON>`, `<MapArc>`, markers, etc.). Ideal for data
   * visualizations (choropleths, arcs, dot maps). Globes get a tinted sphere.
   * Ignored when an explicit `styles` prop is provided.
   */
  blank?: boolean
  children?: ReactNode
  /** Additional CSS classes for the map container */
  className?: string
  /** Show a loading indicator on the map */
  loading?: boolean
  /**
   * Callback fired continuously as the viewport changes (pan, zoom, rotate, pitch).
   * Can be used standalone to observe changes, or with `viewport` prop
   * to enable controlled mode where the map viewport is driven by your state.
   */
  onViewportChange?: (viewport: MapViewport) => void
  /** Map projection type. Use `{ type: "globe" }` for 3D globe view. */
  projection?: MapLibreGL.ProjectionSpecification
  /** Custom map styles for light and dark themes. Overrides the default Carto styles. */
  styles?: {
    dark?: MapStyleOption
    light?: MapStyleOption
  }
  /**
   * Theme for the map. If not provided, automatically detects system preference.
   * Pass your theme value here.
   */
  theme?: Theme
  /**
   * Controlled viewport. When provided with onViewportChange,
   * the map becomes controlled and viewport is driven by this prop.
   */
  viewport?: Partial<MapViewport>
} & Omit<MapLibreGL.MapOptions, "container" | "style">

function DefaultLoader() {
  return (
    <div className="bg-background/50 absolute inset-0 z-10 flex items-center justify-center">
      <div className="flex gap-1">
        <span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full" />
        <span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full [animation-delay:150ms]" />
        <span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full [animation-delay:300ms]" />
      </div>
    </div>
  )
}

function getViewport(map: MapLibreGL.Map): MapViewport {
  const center = map.getCenter()
  return {
    bearing: map.getBearing(),
    center: [center.lng, center.lat],
    pitch: map.getPitch(),
    zoom: map.getZoom(),
  }
}

const Map = forwardRef<MapRef, MapProps>(function Map(
  {
    blank = false,
    children,
    className,
    loading = false,
    onViewportChange,
    projection,
    styles,
    theme: themeProp,
    viewport,
    ...props
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mapLib, setMapLib] = useState<MapLibreModule | null>(null)
  const [mapInstance, setMapInstance] = useState<MapLibreGL.Map | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isStyleLoaded, setIsStyleLoaded] = useState(false)
  const currentStyleRef = useRef<MapStyleOption | null>(null)
  const pendingStyleRef = useRef<MapStyleOption | null>(null)
  const styleSwapInFlightRef = useRef(false)
  const internalUpdateRef = useRef(false)
  const resolvedTheme = useResolvedTheme(themeProp)

  const isControlled = viewport !== undefined && onViewportChange !== undefined

  const onViewportChangeRef = useRef(onViewportChange)
  useEffect(() => {
    onViewportChangeRef.current = onViewportChange
  }, [onViewportChange])

  const stableStyles = useStableValue(styles)
  const isGlobe = projection?.type === "globe"

  const mapStyles = useMemo(() => {
    // Explicit styles win. Otherwise `blank` opts into the transparent
    // tile-less basemap; with neither, fall back to the Carto defaults.
    if (stableStyles) {
      return {
        dark: stableStyles.dark ?? defaultStyles.dark,
        light: stableStyles.light ?? defaultStyles.light,
      }
    }
    if (blank) {
      const style = isGlobe ? blankGlobeStyle : blankMapStyle
      return { dark: style, light: style }
    }
    return defaultStyles
  }, [stableStyles, blank, isGlobe])

  const initOptionsRef = useRef({ mapStyles, props, resolvedTheme, viewport })
  useEffect(() => {
    initOptionsRef.current = { mapStyles, props, resolvedTheme, viewport }
  }, [mapStyles, props, resolvedTheme, viewport])

  // Expose the map instance to the parent component
  useImperativeHandle(ref, () => mapInstance as MapLibreGL.Map, [mapInstance])

  // Initialize the map once maplibre-gl has loaded
  useEffect(() => {
    let cancelled = false
    let map: MapLibreGL.Map | undefined

    loadMapLibre()
      .then((lib) => {
        if (cancelled || !containerRef.current) return

        // Latest props, not the first render's
        const { mapStyles, props, resolvedTheme, viewport } =
          initOptionsRef.current
        const initialStyle =
          resolvedTheme === "dark" ? mapStyles.dark : mapStyles.light
        currentStyleRef.current = initialStyle

        // Create the map (no painter means WebGL2 is unavailable)
        const instance = new lib.Map({
          attributionControl: {
            compact: true,
          },
          container: containerRef.current,
          renderWorldCopies: false,
          style: initialStyle,
          ...props,
          ...viewport,
        })
        if (!instance.painter) throw new lib.GPUInitializationError({}, null)
        map = instance

        // Track load state
        instance.on("load", () => setIsLoaded(true))
        instance.on("style.load", () => {
          styleSwapInFlightRef.current = false
          setIsStyleLoaded(true)
        })
        // Skip viewport changes triggered by internal updates
        instance.on("move", () => {
          if (internalUpdateRef.current) return
          onViewportChangeRef.current?.(getViewport(instance))
        })

        // set values for context
        setMapLib(lib)
        setMapInstance(instance)
      })
      // Rethrow during render so an error boundary catches it
      .catch((error) => {
        if (cancelled) return
        setMapInstance(() => {
          throw error
        })
      })

    return () => {
      cancelled = true
      if (!map) return
      map.remove()
      setIsLoaded(false)
      setIsStyleLoaded(false)
      setMapInstance(null)
    }
  }, [])

  // Sync controlled viewport to map
  useEffect(() => {
    if (!mapInstance || !isControlled || !viewport) return
    if (mapInstance.isMoving()) return

    const current = getViewport(mapInstance)
    const next = {
      bearing: viewport.bearing ?? current.bearing,
      center: viewport.center ?? current.center,
      pitch: viewport.pitch ?? current.pitch,
      zoom: viewport.zoom ?? current.zoom,
    }

    if (
      next.center[0] === current.center[0] &&
      next.center[1] === current.center[1] &&
      next.zoom === current.zoom &&
      next.bearing === current.bearing &&
      next.pitch === current.pitch
    ) {
      return
    }

    internalUpdateRef.current = true
    mapInstance.jumpTo(next)
    internalUpdateRef.current = false
  }, [mapInstance, isControlled, viewport])

  // Handle style change: close the gate (so layer children tear down and
  // re-add on the incoming style) - the swap itself is staged to the effect below.
  useEffect(() => {
    if (!mapInstance || !resolvedTheme) return

    const newStyle = resolvedTheme === "dark" ? mapStyles.dark : mapStyles.light

    if (currentStyleRef.current === newStyle) return

    currentStyleRef.current = newStyle
    pendingStyleRef.current = newStyle
    setIsStyleLoaded(false)
  }, [mapInstance, resolvedTheme, mapStyles])

  useEffect(() => {
    const pendingStyle = pendingStyleRef.current
    if (!mapInstance || !pendingStyle || isStyleLoaded) return

    pendingStyleRef.current = null
    styleSwapInFlightRef.current = true
    // Full reload (no diff) so `style.load` fires deterministically. A
    // successful diff would never fire it, leaving isStyleLoaded stuck false.
    mapInstance.setStyle(pendingStyle, { diff: false })
  }, [mapInstance, isStyleLoaded])

  // Sync projection when the prop changes after mount.
  useEffect(() => {
    if (!mapInstance || !isStyleLoaded || !projection) return
    if (styleSwapInFlightRef.current) return
    mapInstance.setProjection(projection)
  }, [mapInstance, isStyleLoaded, projection])

  const contextValue = useMemo(
    () => ({
      isLoaded: isLoaded && isStyleLoaded,
      map: mapInstance,
      mapLib,
      resolvedTheme,
    }),
    [mapInstance, mapLib, isLoaded, isStyleLoaded, resolvedTheme],
  )

  return (
    <MapContext.Provider value={contextValue}>
      <div
        className={cn("relative h-full w-full", className)}
        ref={containerRef}
      >
        {(!isLoaded || loading) && <DefaultLoader />}
        {/* SSR-safe: children render only when map is loaded on client */}
        {mapInstance && children}
      </div>
    </MapContext.Provider>
  )
})

type MarkerContextValue = {
  map: MapLibreGL.Map | null
  marker: MapLibreGL.Marker
}

const MarkerContext = createContext<MarkerContextValue | null>(null)

function useMarkerContext() {
  const context = useContext(MarkerContext)
  if (!context) {
    throw new Error("Marker components must be used within MapMarker")
  }
  return context
}

type MapMarkerProps = {
  /** Marker subcomponents (MarkerContent, MarkerPopup, MarkerTooltip, MarkerLabel) */
  children: ReactNode
  /** Latitude coordinate for marker position */
  latitude: number
  /** Longitude coordinate for marker position */
  longitude: number
  /** Callback when marker is clicked */
  onClick?: (e: MouseEvent) => void
  /** Callback during marker drag (requires draggable: true) */
  onDrag?: (lngLat: { lat: number; lng: number }) => void
  /** Callback when marker drag ends (requires draggable: true) */
  onDragEnd?: (lngLat: { lat: number; lng: number }) => void
  /** Callback when marker drag starts (requires draggable: true) */
  onDragStart?: (lngLat: { lat: number; lng: number }) => void
  /** Callback when mouse enters marker */
  onMouseEnter?: (e: MouseEvent) => void
  /** Callback when mouse leaves marker */
  onMouseLeave?: (e: MouseEvent) => void
} & Omit<MarkerOptions, "element">

function MapMarker({
  children,
  draggable = false,
  latitude,
  longitude,
  onClick,
  onDrag,
  onDragEnd,
  onDragStart,
  onMouseEnter,
  onMouseLeave,
  ...markerOptions
}: MapMarkerProps) {
  const { map } = useMap()
  const { Marker } = useMapLib()

  const callbacksRef = useRef({
    onClick,
    onDrag,
    onDragEnd,
    onDragStart,
    onMouseEnter,
    onMouseLeave,
  })
  useEffect(() => {
    callbacksRef.current = {
      onClick,
      onDrag,
      onDragEnd,
      onDragStart,
      onMouseEnter,
      onMouseLeave,
    }
  }, [onClick, onDrag, onDragEnd, onDragStart, onMouseEnter, onMouseLeave])

  const marker = useMemo(() => {
    const markerInstance = new Marker({
      ...markerOptions,
      draggable,
      element: document.createElement("div"),
    }).setLngLat([longitude, latitude])

    return markerInstance

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const element = marker.getElement()
    const handleClick = (e: MouseEvent) => callbacksRef.current.onClick?.(e)
    const handleMouseEnter = (e: MouseEvent) =>
      callbacksRef.current.onMouseEnter?.(e)
    const handleMouseLeave = (e: MouseEvent) =>
      callbacksRef.current.onMouseLeave?.(e)
    const handleDragStart = () => {
      const lngLat = marker.getLngLat()
      callbacksRef.current.onDragStart?.({ lat: lngLat.lat, lng: lngLat.lng })
    }
    const handleDrag = () => {
      const lngLat = marker.getLngLat()
      callbacksRef.current.onDrag?.({ lat: lngLat.lat, lng: lngLat.lng })
    }
    const handleDragEnd = () => {
      const lngLat = marker.getLngLat()
      callbacksRef.current.onDragEnd?.({ lat: lngLat.lat, lng: lngLat.lng })
    }

    element.addEventListener("click", handleClick)
    element.addEventListener("mouseenter", handleMouseEnter)
    element.addEventListener("mouseleave", handleMouseLeave)
    marker.on("dragstart", handleDragStart)
    marker.on("drag", handleDrag)
    marker.on("dragend", handleDragEnd)

    return () => {
      element.removeEventListener("click", handleClick)
      element.removeEventListener("mouseenter", handleMouseEnter)
      element.removeEventListener("mouseleave", handleMouseLeave)
      marker.off("dragstart", handleDragStart)
      marker.off("drag", handleDrag)
      marker.off("dragend", handleDragEnd)
    }
  }, [marker])

  useEffect(() => {
    if (!map) return

    marker.addTo(map)

    return () => {
      marker.remove()
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  const { offset, pitchAlignment, rotation, rotationAlignment } = markerOptions

  useEffect(() => {
    const current = marker.getLngLat()
    if (current.lng !== longitude || current.lat !== latitude) {
      marker.setLngLat([longitude, latitude])
    }

    if (marker.isDraggable() !== draggable) {
      marker.setDraggable(draggable)
    }

    const currentOffset = marker.getOffset()
    const newOffset = offset ?? [0, 0]
    const [newOffsetX, newOffsetY] = Array.isArray(newOffset)
      ? newOffset
      : [newOffset.x, newOffset.y]
    if (currentOffset.x !== newOffsetX || currentOffset.y !== newOffsetY) {
      marker.setOffset(newOffset)
    }

    if (marker.getRotation() !== (rotation ?? 0)) {
      marker.setRotation(rotation ?? 0)
    }
    if (marker.getRotationAlignment() !== (rotationAlignment ?? "auto")) {
      marker.setRotationAlignment(rotationAlignment ?? "auto")
    }
    if (marker.getPitchAlignment() !== (pitchAlignment ?? "auto")) {
      marker.setPitchAlignment(pitchAlignment ?? "auto")
    }
  }, [
    marker,
    longitude,
    latitude,
    draggable,
    offset,
    rotation,
    rotationAlignment,
    pitchAlignment,
  ])

  return (
    <MarkerContext.Provider value={{ map, marker }}>
      {children}
    </MarkerContext.Provider>
  )
}

type MarkerContentProps = {
  /** Custom marker content. Defaults to a blue dot if not provided */
  children?: ReactNode
  /** Additional CSS classes for the marker container */
  className?: string
}

function MarkerContent({ children, className }: MarkerContentProps) {
  const { marker } = useMarkerContext()

  return createPortal(
    <div className={cn("relative cursor-pointer", className)}>
      {children || <DefaultMarkerIcon />}
    </div>,
    marker.getElement(),
  )
}

function DefaultMarkerIcon() {
  return (
    <div className="relative h-4 w-4 rounded-full border-2 border-muted-foreground dark:border-white bg-primary shadow-lg" />
  )
}

function PopupCloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      aria-label="Close popup"
      className="focus-visible:ring-ring hover:bg-muted text-foreground absolute top-1 right-1 z-10 inline-flex size-5 cursor-pointer items-center justify-center rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
      onClick={onClick}
      type="button"
    >
      <X className="size-3.5" />
    </button>
  )
}

type MarkerPopupProps = {
  /** Popup content */
  children: ReactNode
  /** Additional CSS classes for the popup container */
  className?: string
  /** Show a close button in the popup (default: false) */
  closeButton?: boolean
} & Omit<PopupOptions, "className" | "closeButton">

function MarkerPopup({
  children,
  className,
  closeButton = false,
  ...popupOptions
}: MarkerPopupProps) {
  const { map, marker } = useMarkerContext()
  const { Popup } = useMapLib()
  const container = useMemo(() => document.createElement("div"), [])
  const { maxWidth, offset } = popupOptions

  const popup = useMemo(() => {
    const popupInstance = new Popup({
      offset: 16,
      ...popupOptions,
      closeButton: false,
    })
      .setMaxWidth("none")
      .setDOMContent(container)

    return popupInstance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!map) return

    popup.setDOMContent(container)
    marker.setPopup(popup)

    return () => {
      marker.setPopup(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  // Sync popup options when they change.
  useEffect(() => {
    popup.setOffset(offset ?? 16)
    if (maxWidth) {
      popup.setMaxWidth(maxWidth)
    }
  }, [popup, offset, maxWidth])

  const handleClose = () => popup.remove()

  return createPortal(
    <div
      className={cn(
        "bg-popover text-popover-foreground rounded-md relative max-w-62 border p-3 shadow-md",
        "animate-in fade-in-0 zoom-in-95 duration-200 ease-out",
        className,
      )}
    >
      {closeButton && <PopupCloseButton onClick={handleClose} />}
      {children}
    </div>,
    container,
  )
}

type MarkerTooltipProps = {
  /** Tooltip content */
  children: ReactNode
  /** Additional CSS classes for the tooltip container */
  className?: string
} & Omit<PopupOptions, "className" | "closeButton" | "closeOnClick">

function MarkerTooltip({
  children,
  className,
  ...popupOptions
}: MarkerTooltipProps) {
  const { map, marker } = useMarkerContext()
  const { Popup } = useMapLib()
  const container = useMemo(() => document.createElement("div"), [])
  const { maxWidth, offset } = popupOptions

  const tooltip = useMemo(() => {
    const tooltipInstance = new Popup({
      offset: 16,
      ...popupOptions,
      closeButton: false,
      closeOnClick: true,
    }).setMaxWidth("none")

    return tooltipInstance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!map) return

    tooltip.setDOMContent(container)

    const handleMouseEnter = () => {
      tooltip.setLngLat(marker.getLngLat()).addTo(map)
    }
    const handleMouseLeave = () => tooltip.remove()

    marker.getElement()?.addEventListener("mouseenter", handleMouseEnter)
    marker.getElement()?.addEventListener("mouseleave", handleMouseLeave)

    return () => {
      marker.getElement()?.removeEventListener("mouseenter", handleMouseEnter)
      marker.getElement()?.removeEventListener("mouseleave", handleMouseLeave)
      tooltip.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  // Sync tooltip options when they change.
  useEffect(() => {
    tooltip.setOffset(offset ?? 16)
    if (maxWidth) {
      tooltip.setMaxWidth(maxWidth)
    }
  }, [tooltip, offset, maxWidth])

  return createPortal(
    <div
      className={cn(
        "bg-foreground rounded text-background pointer-events-none px-2 py-1 text-xs text-balance shadow-md",
        "animate-in fade-in-0 zoom-in-95 duration-200 ease-out",
        className,
      )}
    >
      {children}
    </div>,
    container,
  )
}

type MarkerLabelProps = {
  /** Label text content */
  children: ReactNode
  /** Additional CSS classes for the label */
  className?: string
  /** Position of the label relative to the marker (default: "top") */
  position?: "top" | "bottom"
}

function MarkerLabel({
  children,
  className,
  position = "top",
}: MarkerLabelProps) {
  const positionClasses = {
    bottom: "top-full mt-1",
    top: "bottom-full mb-1",
  }

  return (
    <div
      className={cn(
        "absolute left-1/2 -translate-x-1/2 whitespace-nowrap",
        "text-foreground text-[10px] font-medium",
        positionClasses[position],
        className,
      )}
    >
      {children}
    </div>
  )
}

type MapControlsProps = {
  /** Additional CSS classes for the controls container */
  className?: string
  /** Callback with user coordinates when located */
  onLocate?: (coords: { latitude: number; longitude: number }) => void
  /** Position of the controls on the map (default: "bottom-right") */
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right"
  /** Show compass button to reset bearing (default: false) */
  showCompass?: boolean
  /** Show fullscreen toggle button (default: false) */
  showFullscreen?: boolean
  /** Show locate button to find user's location (default: false) */
  showLocate?: boolean
  /** Show zoom in/out buttons (default: true) */
  showZoom?: boolean
}

const positionClasses = {
  "bottom-left": "bottom-2 left-2",
  "bottom-right": "bottom-10 right-2",
  "top-left": "top-2 left-2",
  "top-right": "top-2 right-2",
}

function ControlGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-border bg-background [&>button:not(:last-child)]:border-border flex flex-col overflow-hidden border shadow-sm [&>button:not(:last-child)]:border-b">
      {children}
    </div>
  )
}

function ControlButton({
  children,
  disabled = false,
  label,
  onClick,
}: {
  children: React.ReactNode
  disabled?: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-label={label}
      className={cn(
        "flex size-8 items-center justify-center transition-colors",
        "first:rounded-t-none last:rounded-b-none",
        "hover:bg-accent dark:hover:bg-accent/40",
        "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        "disabled:pointer-events-none disabled:opacity-50",
      )}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}

function MapControls({
  className,
  onLocate,
  position = "bottom-right",
  showCompass = false,
  showFullscreen = false,
  showLocate = false,
  showZoom = true,
}: MapControlsProps) {
  const { map } = useMap()
  const [waitingForLocation, setWaitingForLocation] = useState(false)

  const handleZoomIn = useCallback(() => {
    map?.zoomTo(map.getZoom() + 1, { duration: 300 })
  }, [map])

  const handleZoomOut = useCallback(() => {
    map?.zoomTo(map.getZoom() - 1, { duration: 300 })
  }, [map])

  const handleResetBearing = useCallback(() => {
    map?.resetNorthPitch({ duration: 300 })
  }, [map])

  const handleLocate = useCallback(() => {
    if (!("geolocation" in navigator)) return
    setWaitingForLocation(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }
        map?.flyTo({
          center: [coords.longitude, coords.latitude],
          duration: 1500,
          zoom: 14,
        })
        onLocate?.(coords)
        setWaitingForLocation(false)
      },
      (error) => {
        console.error("Error getting location:", error)
        setWaitingForLocation(false)
      },
      // Without a timeout the spec default is Infinity: a dismissed permission
      // prompt would leave the button disabled forever.
      { timeout: 10000 },
    )
  }, [map, onLocate])

  const handleFullscreen = useCallback(() => {
    const container = map?.getContainer()
    if (!container) return
    if (document.fullscreenElement) {
      void document
        .exitFullscreen()
        .catch((error) => console.error("Failed to exit fullscreen:", error))
    } else {
      void container
        .requestFullscreen()
        .catch((error) => console.error("Failed to enter fullscreen:", error))
    }
  }, [map])

  return (
    <div
      className={cn(
        "absolute z-10 flex flex-col gap-1.5",
        positionClasses[position],
        className,
      )}
    >
      {showZoom && (
        <ControlGroup>
          <ControlButton label="Zoom in" onClick={handleZoomIn}>
            <Plus className="size-4" />
          </ControlButton>
          <ControlButton label="Zoom out" onClick={handleZoomOut}>
            <Minus className="size-4" />
          </ControlButton>
        </ControlGroup>
      )}
      {showCompass && (
        <ControlGroup>
          <CompassButton onClick={handleResetBearing} />
        </ControlGroup>
      )}
      {showLocate && (
        <ControlGroup>
          <ControlButton
            disabled={waitingForLocation}
            label="Find my location"
            onClick={handleLocate}
          >
            {waitingForLocation ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Locate className="size-4" />
            )}
          </ControlButton>
        </ControlGroup>
      )}
      {showFullscreen && (
        <ControlGroup>
          <ControlButton label="Toggle fullscreen" onClick={handleFullscreen}>
            <Maximize className="size-4" />
          </ControlButton>
        </ControlGroup>
      )}
    </div>
  )
}

function CompassButton({ onClick }: { onClick: () => void }) {
  const { map } = useMap()
  const compassRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (!map || !compassRef.current) return

    const compass = compassRef.current

    const updateRotation = () => {
      const bearing = map.getBearing()
      const pitch = map.getPitch()
      compass.style.transform = `rotateX(${pitch}deg) rotateZ(${-bearing}deg)`
    }

    map.on("rotate", updateRotation)
    map.on("pitch", updateRotation)
    updateRotation()

    return () => {
      map.off("rotate", updateRotation)
      map.off("pitch", updateRotation)
    }
  }, [map])

  return (
    <ControlButton label="Reset bearing to north" onClick={onClick}>
      <svg
        className="size-5"
        ref={compassRef}
        style={{ transformStyle: "preserve-3d" }}
        viewBox="0 0 24 24"
      >
        <path className="fill-red-500" d="M12 2L16 12H12V2Z" />
        <path className="fill-red-300" d="M12 2L8 12H12V2Z" />
        <path className="fill-muted-foreground/60" d="M12 22L16 12H12V22Z" />
        <path className="fill-muted-foreground/30" d="M12 22L8 12H12V22Z" />
      </svg>
    </ControlButton>
  )
}

type MapPopupProps = {
  /** Popup content */
  children: ReactNode
  /** Additional CSS classes for the popup container */
  className?: string
  /** Show a close button in the popup (default: false) */
  closeButton?: boolean
  /** Latitude coordinate for popup position */
  latitude: number
  /** Longitude coordinate for popup position */
  longitude: number
  /** Callback when popup is closed */
  onClose?: () => void
} & Omit<PopupOptions, "className" | "closeButton">

function MapPopup({
  children,
  className,
  closeButton = false,
  latitude,
  longitude,
  onClose,
  ...popupOptions
}: MapPopupProps) {
  const { map } = useMap()
  const { Popup } = useMapLib()
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  const container = useMemo(() => document.createElement("div"), [])
  const { maxWidth, offset } = popupOptions

  const popup = useMemo(() => {
    const popupInstance = new Popup({
      offset: 16,
      ...popupOptions,
      closeButton: false,
    })
      .setMaxWidth("none")
      .setLngLat([longitude, latitude])

    return popupInstance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!map) return

    const onCloseProp = () => onCloseRef.current?.()

    popup.on("close", onCloseProp)

    popup.setDOMContent(container)
    popup.addTo(map)

    return () => {
      popup.off("close", onCloseProp)
      if (popup.isOpen()) {
        popup.remove()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  // Sync popup position and options when they change.
  useEffect(() => {
    const current = popup.getLngLat()
    if (!current || current.lng !== longitude || current.lat !== latitude) {
      popup.setLngLat([longitude, latitude])
    }
    popup.setOffset(offset ?? 16)
    if (maxWidth) {
      popup.setMaxWidth(maxWidth)
    }
  }, [popup, longitude, latitude, offset, maxWidth])

  const handleClose = () => {
    popup.remove()
  }

  return createPortal(
    <div
      className={cn(
        "bg-popover text-popover-foreground relative max-w-62 border p-3 shadow-md",
        "animate-in fade-in-0 zoom-in-95 duration-200 ease-out",
        className,
      )}
    >
      {closeButton && <PopupCloseButton onClick={handleClose} />}
      {children}
    </div>,
    container,
  )
}

/** A position along a route: an endpoint, the progress cut, or a 0-1 fraction. */
type RouteAnchor = "start" | "end" | "progress" | number

type RouteMeasure = {
  /** Distance from the first coordinate to each vertex. */
  cumulative: number[]
  /** Length of the whole route. `0` for routes with fewer than two vertices. */
  total: number
}

const EMPTY_ROUTE_MEASURE: RouteMeasure = { cumulative: [], total: 0 }
const EMPTY_COORDINATES: [number, number][] = []

/**
 * `beforeId`, but only when that layer is actually in the style. MapLibre's
 * `addLayer` fires an error and returns *without adding the layer* when
 * `before` is missing, which would silently drop the route — easy to hit with
 * a `beforeId` that exists in one basemap but not another.
 */
function resolveBeforeId(map: MapLibreGL.Map, beforeId: string | undefined) {
  return beforeId && map.getLayer(beforeId) ? beforeId : undefined
}

function clampFraction(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/**
 * Cumulative length along the route. Segment lengths use an equirectangular
 * approximation (longitude scaled by cos(latitude)) — accurate enough for
 * splitting a route at a fraction, and much cheaper than haversine.
 */
function measureRoute(coordinates: [number, number][]): RouteMeasure {
  if (coordinates.length < 2) return EMPTY_ROUTE_MEASURE

  const cumulative = [0]
  let total = 0

  for (let i = 1; i < coordinates.length; i += 1) {
    const [lng1, lat1] = coordinates[i - 1]
    const [lng2, lat2] = coordinates[i]
    const midLat = ((lat1 + lat2) / 2) * (Math.PI / 180)
    total += Math.hypot((lng2 - lng1) * Math.cos(midLat), lat2 - lat1)
    cumulative.push(total)
  }

  return { cumulative, total }
}

/** Index of the segment that contains `distance`, clamped to the route. */
function findSegmentIndex(cumulative: number[], distance: number) {
  let low = 0
  let high = cumulative.length - 1

  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (cumulative[mid] < distance) low = mid + 1
    else high = mid
  }

  return Math.min(low === 0 ? 0 : low - 1, cumulative.length - 2)
}

/** The [longitude, latitude] sitting `fraction` of the way along the route. */
function pointAtFraction(
  coordinates: [number, number][],
  measure: RouteMeasure,
  fraction: number,
): [number, number] | null {
  if (coordinates.length === 0) return null
  if (coordinates.length === 1 || measure.total === 0) return coordinates[0]

  const target = measure.total * clampFraction(fraction)
  const index = findSegmentIndex(measure.cumulative, target)
  const [lng1, lat1] = coordinates[index]
  const [lng2, lat2] = coordinates[index + 1]
  const segment = measure.cumulative[index + 1] - measure.cumulative[index]
  const ratio =
    segment === 0 ? 0 : (target - measure.cumulative[index]) / segment

  return [lng1 + (lng2 - lng1) * ratio, lat1 + (lat2 - lat1) * ratio]
}

/**
 * The portion of the route up to `fraction`. The final point is interpolated,
 * so the slice ends exactly at the fraction rather than at the nearest vertex.
 */
function sliceAtFraction(
  coordinates: [number, number][],
  measure: RouteMeasure,
  fraction: number,
): [number, number][] {
  if (coordinates.length < 2) return []

  const t = clampFraction(fraction)
  if (t <= 0 || measure.total === 0) return []
  if (t >= 1) return coordinates

  const target = measure.total * t
  const index = findSegmentIndex(measure.cumulative, target)
  const point = pointAtFraction(coordinates, measure, t)
  const traveled = coordinates.slice(0, index + 1)
  if (point) traveled.push(point)

  return traveled
}

type RouteContextValue = {
  /** Layer the route sits below. Child layers insert before it too. */
  beforeId: string | undefined
  /** Base line style, with `active` overrides already applied. */
  color: string
  coordinates: [number, number][]
  dashArray: [number, number] | undefined
  /** Resolved route id — child layers namespace themselves with it. */
  id: string
  opacity: number
  /**
   * Resolves an anchor to a coordinate. `null` when the route is empty, or
   * for `"progress"` while `progress` is unset.
   */
  pointAt: (at: RouteAnchor) => [number, number] | null
  progress: number | undefined
  /** True once the base source and layer are on the map. */
  ready: boolean
  /** Registers a child layer so it follows the route when `active` flips. */
  registerLayer: (layerId: string) => () => void
  /** The traveled slice of the route. Empty when `progress` is unset. */
  traveled: [number, number][]
  width: number
}

const RouteContext = createContext<RouteContextValue | null>(null)

function useMapRoute() {
  const context = useContext(RouteContext)
  if (!context) {
    throw new Error("Route components must be used within MapRoute")
  }
  return context
}

type MapRouteProps = {
  /**
   * Marks this route as the selected one: it moves above sibling routes and
   * switches to the `active*` styles below. (default: false)
   */
  active?: boolean
  /** Line color while `active`. Falls back to `color`. */
  activeColor?: string
  /** Dash pattern while `active`. Falls back to `dashArray`. */
  activeDashArray?: [number, number]
  /** Line opacity while `active`. Falls back to `opacity`. */
  activeOpacity?: number
  /** Line width while `active`. Falls back to `width`. */
  activeWidth?: number
  /** Optional MapLibre layer id to insert the route layers before (z-order control). */
  beforeId?: string
  /** Route subcomponents (RouteProgress, RouteMarker) */
  children?: ReactNode
  /** Line color as CSS color value (default: "#4285F4") */
  color?: string
  /**
   * The route as [longitude, latitude] pairs. This is the only input the
   * component needs, so any routing service works: fetch in the parent and
   * pass the geometry (for GeoJSON responses, `route.geometry.coordinates`).
   */
  coordinates: [number, number][]
  /** Dash pattern [dash length, gap length] for dashed lines */
  dashArray?: [number, number]
  /** Optional unique identifier for the route layer */
  id?: string
  /** Whether the route is interactive - shows pointer cursor on hover (default: true) */
  interactive?: boolean
  /** Callback when the route line is clicked */
  onClick?: () => void
  /** Callback when mouse enters the route line */
  onMouseEnter?: () => void
  /** Callback when mouse leaves the route line */
  onMouseLeave?: () => void
  /** Line opacity from 0 to 1 (default: 0.8) */
  opacity?: number
  /**
   * Fraction of the route already covered, from 0 to 1. Drives `RouteProgress`
   * and the `"progress"` anchor on `RouteMarker`.
   */
  progress?: number
  /** Line width in pixels (default: 3) */
  width?: number
}

function MapRoute({
  active = false,
  activeColor,
  activeDashArray,
  activeOpacity,
  activeWidth,
  beforeId,
  children,
  color = "#4285F4",
  coordinates: coordinatesProp,
  dashArray,
  id: propId,
  interactive = true,
  onClick,
  onMouseEnter,
  onMouseLeave,
  opacity = 0.8,
  progress,
  width = 3,
}: MapRouteProps) {
  const { isLoaded, map } = useMap()
  const autoId = useId()
  const id = propId ?? autoId
  const sourceId = `route-source-${id}`
  const layerId = `route-layer-${id}`
  const [ready, setReady] = useState(false)

  // Callers often pass `data?.coordinates ?? []`, a fresh array each render.
  // Collapse empties to one shared instance so nothing downstream re-runs.
  const coordinates =
    coordinatesProp.length > 0 ? coordinatesProp : EMPTY_COORDINATES

  const resolvedColor = active ? (activeColor ?? color) : color
  const resolvedWidth = active ? (activeWidth ?? width) : width
  const resolvedOpacity = active ? (activeOpacity ?? opacity) : opacity
  const resolvedDashArray = active ? (activeDashArray ?? dashArray) : dashArray

  const measure = useMemo(() => measureRoute(coordinates), [coordinates])
  const traveled = useMemo(
    () =>
      progress === undefined
        ? []
        : sliceAtFraction(coordinates, measure, progress),
    [coordinates, measure, progress],
  )

  const pointAt = useCallback(
    (at: RouteAnchor) => {
      if (coordinates.length === 0) return null
      if (at === "start") return coordinates[0]
      if (at === "end") return coordinates[coordinates.length - 1]
      if (at === "progress") {
        if (progress === undefined) return null
        return pointAtFraction(coordinates, measure, progress)
      }
      return pointAtFraction(coordinates, measure, at)
    },
    [coordinates, measure, progress],
  )

  // Child layers, in the order they mounted. Kept in a ref so registering one
  // doesn't re-render the route.
  const childLayersRef = useRef<string[]>([])
  const registerLayer = useCallback((childLayerId: string) => {
    childLayersRef.current = [...childLayersRef.current, childLayerId]
    return () => {
      childLayersRef.current = childLayersRef.current.filter(
        (entry) => entry !== childLayerId,
      )
    }
  }, [])

  // Add source and layer on mount
  useEffect(() => {
    if (!isLoaded || !map) return

    map.addSource(sourceId, {
      data: {
        geometry: { coordinates: [], type: "LineString" },
        properties: {},
        type: "Feature",
      },
      type: "geojson",
    })

    map.addLayer(
      {
        id: layerId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": resolvedColor,
          "line-opacity": resolvedOpacity,
          "line-width": resolvedWidth,
          ...(resolvedDashArray && { "line-dasharray": resolvedDashArray }),
        },
        source: sourceId,
        type: "line",
      },
      resolveBeforeId(map, beforeId),
    )

    // Children add their layers once this is set, which keeps them above the
    // base line: child effects would otherwise run before this one.
    let active = true
    queueMicrotask(() => {
      if (active) setReady(true)
    })

    return () => {
      active = false
      setReady(false)
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      } catch {
        // ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, map])

  // When coordinates change, update the source data
  useEffect(() => {
    if (!isLoaded || !map) return

    const source = map.getSource(sourceId) as MapLibreGL.GeoJSONSource
    if (source) {
      void source
        .setData({
          geometry: {
            coordinates: coordinates.length < 2 ? [] : coordinates,
            type: "LineString",
          },
          properties: {},
          type: "Feature",
        })
        .catch((error) =>
          console.error("Failed to update route source:", error),
        )
    }
  }, [isLoaded, map, coordinates, sourceId])

  useEffect(() => {
    if (!isLoaded || !map || !map.getLayer(layerId)) return

    map.setPaintProperty(layerId, "line-color", resolvedColor)
    map.setPaintProperty(layerId, "line-width", resolvedWidth)
    map.setPaintProperty(layerId, "line-opacity", resolvedOpacity)
    map.setPaintProperty(layerId, "line-dasharray", resolvedDashArray)
  }, [
    isLoaded,
    map,
    layerId,
    resolvedColor,
    resolvedWidth,
    resolvedOpacity,
    resolvedDashArray,
  ])

  // Raise the active route (and anything it owns) above its siblings. With a
  // `beforeId` it moves to the top of the group below that layer instead.
  // Siblings that mount later (alternatives arriving from a request) add
  // their layers on top, so the raise also re-runs on style changes.
  useEffect(() => {
    if (!ready || !map || !active) return

    // Which layers exist, ignoring their order.
    let lastLayerSet = ""

    const raise = () => {
      const order = map.getLayersOrder()

      // React only when layers are added or removed, never to a reorder.
      // `moveLayer` fires "styledata" itself, so reacting to order would loop
      // — with one route against its own move, and with two `active` routes
      // against each other, forever.
      const layerSet = [...order].sort().join("|")
      if (layerSet === lastLayerSet) return
      lastLayerSet = layerSet

      const owned = [layerId, ...childLayersRef.current].filter((entry) =>
        map.getLayer(entry),
      )
      if (owned.length === 0) return

      const before = resolveBeforeId(map, beforeId)
      const limit = before ? order.indexOf(before) : order.length
      const top = order.slice(Math.max(0, limit - owned.length), limit)
      if (owned.every((entry, index) => top[index] === entry)) return

      for (const entry of owned) map.moveLayer(entry, before)
    }

    raise()
    map.on("styledata", raise)

    return () => {
      map.off("styledata", raise)
    }
  }, [ready, map, active, layerId, beforeId])

  // Handle click and hover events
  useEffect(() => {
    if (!isLoaded || !map || !interactive) return

    const handleClick = () => {
      onClick?.()
    }
    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = "pointer"
      onMouseEnter?.()
    }
    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = ""
      onMouseLeave?.()
    }

    map.on("click", layerId, handleClick)
    map.on("mouseenter", layerId, handleMouseEnter)
    map.on("mouseleave", layerId, handleMouseLeave)

    return () => {
      map.off("click", layerId, handleClick)
      map.off("mouseenter", layerId, handleMouseEnter)
      map.off("mouseleave", layerId, handleMouseLeave)
    }
  }, [isLoaded, map, layerId, onClick, onMouseEnter, onMouseLeave, interactive])

  const contextValue = useMemo(
    () => ({
      beforeId,
      color: resolvedColor,
      coordinates,
      dashArray: resolvedDashArray,
      id,
      opacity: resolvedOpacity,
      pointAt,
      progress,
      ready,
      registerLayer,
      traveled,
      width: resolvedWidth,
    }),
    [
      id,
      ready,
      coordinates,
      traveled,
      progress,
      resolvedColor,
      resolvedWidth,
      resolvedOpacity,
      resolvedDashArray,
      beforeId,
      pointAt,
      registerLayer,
    ],
  )

  return (
    <RouteContext.Provider value={contextValue}>
      {children}
    </RouteContext.Provider>
  )
}

type RouteProgressProps = {
  /** Line color for the traveled portion. Defaults to the route's color. */
  color?: string
  /** Dash pattern [dash length, gap length] for dashed lines. */
  dashArray?: [number, number]
  /** Line opacity from 0 to 1. Defaults to the route's opacity. */
  opacity?: number
  /** Line width in pixels. Defaults to the route's width. */
  width?: number
}

/**
 * Draws the traveled portion of the parent `MapRoute` on top of the base line.
 * Renders nothing until the route has a `progress` value.
 */
function RouteProgress({
  color,
  dashArray,
  opacity,
  width,
}: RouteProgressProps) {
  const { isLoaded, map } = useMap()
  const route = useMapRoute()
  const { beforeId, ready, registerLayer, traveled } = route

  const sourceId = `route-progress-source-${route.id}`
  const layerId = `route-progress-layer-${route.id}`

  const resolvedColor = color ?? route.color
  const resolvedWidth = width ?? route.width
  const resolvedOpacity = opacity ?? route.opacity

  // Added only once the parent's layer exists, so this always paints above it.
  useEffect(() => {
    if (!ready || !map) return

    map.addSource(sourceId, {
      data: {
        geometry: { coordinates: [], type: "LineString" },
        properties: {},
        type: "Feature",
      },
      type: "geojson",
    })

    // Sits directly above the parent line: same `beforeId` boundary, added
    // after it.
    map.addLayer(
      {
        id: layerId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": resolvedColor,
          "line-opacity": resolvedOpacity,
          "line-width": resolvedWidth,
          ...(dashArray && { "line-dasharray": dashArray }),
        },
        source: sourceId,
        type: "line",
      },
      resolveBeforeId(map, beforeId),
    )

    const unregister = registerLayer(layerId)

    return () => {
      unregister()
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      } catch {
        // ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, map])

  useEffect(() => {
    if (!ready || !map) return

    const source = map.getSource(sourceId) as MapLibreGL.GeoJSONSource
    if (source) {
      void source
        .setData({
          geometry: {
            coordinates: traveled.length < 2 ? [] : traveled,
            type: "LineString",
          },
          properties: {},
          type: "Feature",
        })
        .catch((error) =>
          console.error("Failed to update route progress source:", error),
        )
    }
  }, [ready, map, traveled, sourceId])

  useEffect(() => {
    if (!isLoaded || !map || !map.getLayer(layerId)) return

    map.setPaintProperty(layerId, "line-color", resolvedColor)
    map.setPaintProperty(layerId, "line-width", resolvedWidth)
    map.setPaintProperty(layerId, "line-opacity", resolvedOpacity)
    map.setPaintProperty(layerId, "line-dasharray", dashArray)
  }, [
    isLoaded,
    map,
    layerId,
    resolvedColor,
    resolvedWidth,
    resolvedOpacity,
    dashArray,
  ])

  return null
}

type RouteMarkerProps = {
  /**
   * Where to pin the marker: an endpoint, the route's progress point, or a
   * 0-1 fraction along the line.
   */
  at: RouteAnchor
} & Omit<MapMarkerProps, "longitude" | "latitude">

/**
 * A `MapMarker` anchored to a position along the parent `MapRoute`. Takes the
 * same children as `MapMarker` (`MarkerContent`, `MarkerPopup`, ...).
 */
function RouteMarker({ at, children, ...markerProps }: RouteMarkerProps) {
  const { pointAt } = useMapRoute()
  const position = pointAt(at)

  // Nothing to pin to yet: the route is empty (coordinates usually arrive
  // from a request), or `at="progress"` is waiting on a `progress` value.
  if (!position) return null

  return (
    <MapMarker latitude={position[1]} longitude={position[0]} {...markerProps}>
      {children}
    </MapMarker>
  )
}

type MapGeoJSONData<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
> =
  | GeoJSON.FeatureCollection<GeoJSON.Geometry, P>
  | GeoJSON.Feature<GeoJSON.Geometry, P>
  | GeoJSON.Geometry
  | string

type MapFillPaint = NonNullable<MapLibreGL.FillLayerSpecification["paint"]>
type MapLinePaint = NonNullable<MapLibreGL.LineLayerSpecification["paint"]>

/** A rendered feature with strongly-typed `properties`. */
type MapGeoJSONFeature<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
> = Omit<MapLibreGL.MapGeoJSONFeature, "properties"> & { properties: P }

/** Event payload passed to MapGeoJSON interaction callbacks. */
type MapGeoJSONEvent<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
> = {
  /** The feature under the cursor, with its typed GeoJSON properties. */
  feature: MapGeoJSONFeature<P>
  /** Latitude of the cursor at the time of the event. */
  latitude: number
  /** Longitude of the cursor at the time of the event. */
  longitude: number
  /** The underlying MapLibre mouse event for advanced use cases. */
  originalEvent: MapLibreGL.MapLayerMouseEvent
}

type MapGeoJSONProps<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
> = {
  /** Optional MapLibre layer id to insert the layers before (z-order control). */
  beforeId?: string
  /** GeoJSON data (FeatureCollection, Feature, Geometry) or a URL to fetch it from. */
  data: MapGeoJSONData<P>
  /**
   * Paint merged onto the fill layer for the feature under the cursor, applied
   * as a `case` expression keyed on hover feature-state. Requires `promoteId`.
   */
  fillHoverPaint?: MapFillPaint
  /**
   * Paint for the polygon fill layer. Merged on top of a theme-aware monochrome
   * surface tone (`fill-color`). Pass `false` to omit the fill layer entirely
   * (e.g. outlines only).
   */
  fillPaint?: MapFillPaint | false
  /** Optional unique identifier prefix for the source/layers. Auto-generated if not provided. */
  id?: string
  /** Whether features respond to mouse events (default: false). */
  interactive?: boolean
  /**
   * Paint for the outline layer. Merged on top of a hairline default
   * (`line-color` = a near-surface neutral, `line-width` = 0.5) for thin
   * separators. Override `line-color` if your container differs, or pass
   * `false` to omit the layer.
   */
  linePaint?: MapLinePaint | false
  /** Callback when a feature is clicked. */
  onClick?: (e: MapGeoJSONEvent<P>) => void
  /** Callback fired when the hovered feature changes; `null` when the cursor leaves. */
  onHover?: (e: MapGeoJSONEvent<P> | null) => void
  /**
   * Feature property to promote to the feature `id`. Required for hover
   * feature-state (`fillHoverPaint`) and stable `onHover`/`onClick` payloads.
   */
  promoteId?: string
}

// Monochrome defaults: a neutral-gray fill (hex of the grayscale chart tokens)
// with a fixed near-surface line for thin separators. Colors are hardcoded (not
// theme tokens), tuned for a typical light/dark surface. Override via
// `fillPaint` / `linePaint`.
const GEOJSON_DEFAULT_COLORS = {
  dark: { fill: "#404040", line: "#171717" },
  light: { fill: "#d4d4d4", line: "#ffffff" },
} satisfies Record<Theme, { fill: string; line: string }>

/**
 * Renders arbitrary GeoJSON as fill + outline layers on the map. Composes like
 * `MapRoute` / `MapArc` — drop it inside `<Map>` (typically with `blank`) for
 * choropleths and region/data maps. For full control over expressions and
 * multiple layers, manage layers directly via `useMap()` instead.
 */
function MapGeoJSON<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
>({
  beforeId,
  data,
  fillHoverPaint,
  fillPaint,
  id: propId,
  interactive = false,
  linePaint,
  onClick,
  onHover,
  promoteId,
}: MapGeoJSONProps<P>) {
  const { isLoaded, map, resolvedTheme } = useMap()
  const autoId = useId()
  const id = propId ?? autoId
  const sourceId = `geojson-source-${id}`
  const fillLayerId = `geojson-fill-${id}`
  const lineLayerId = `geojson-line-${id}`

  const defaults = GEOJSON_DEFAULT_COLORS[resolvedTheme]

  const showFill = fillPaint !== false
  const showLine = linePaint !== false

  const mergedFillPaint = useMemo(
    () =>
      mergeHoverPaint(
        { "fill-color": defaults.fill, ...(fillPaint || {}) },
        fillHoverPaint,
      ),
    [defaults.fill, fillPaint, fillHoverPaint],
  )
  const mergedLinePaint = useMemo(
    () => ({
      "line-color": defaults.line,
      "line-width": 0.5,
      ...(linePaint || {}),
    }),
    [defaults.line, linePaint],
  )
  const latestRef = useRef({ onClick, onHover })
  useEffect(() => {
    latestRef.current = { onClick, onHover }
  }, [onClick, onHover])

  // Add source on mount.
  useEffect(() => {
    if (!isLoaded || !map) return

    map.addSource(sourceId, {
      data,
      type: "geojson",
      ...(promoteId ? { promoteId } : {}),
    })

    return () => {
      try {
        if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId)
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      } catch {
        // style may be mid-reload
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, map])

  // Sync data when it changes.
  useEffect(() => {
    if (!isLoaded || !map) return
    const source = map.getSource(sourceId) as
      | MapLibreGL.GeoJSONSource
      | undefined
    void source
      ?.setData(data as never)
      .catch((error) =>
        console.error("Failed to update GeoJSON source:", error),
      )
  }, [isLoaded, map, data, sourceId])

  // Sync layers and paint when visibility or styling changes.
  useEffect(() => {
    if (!isLoaded || !map) return

    const source = map.getSource(sourceId)
    if (!source) return

    if (showFill && !map.getLayer(fillLayerId)) {
      map.addLayer(
        {
          id: fillLayerId,
          paint: mergedFillPaint,
          source: sourceId,
          type: "fill",
        },
        beforeId,
      )
    } else if (!showFill && map.getLayer(fillLayerId)) {
      map.removeLayer(fillLayerId)
    }

    if (showLine && !map.getLayer(lineLayerId)) {
      map.addLayer(
        {
          id: lineLayerId,
          paint: mergedLinePaint,
          source: sourceId,
          type: "line",
        },
        beforeId,
      )
    } else if (!showLine && map.getLayer(lineLayerId)) {
      map.removeLayer(lineLayerId)
    }

    if (showFill && map.getLayer(fillLayerId)) {
      for (const [key, value] of Object.entries(mergedFillPaint)) {
        map.setPaintProperty(
          fillLayerId,
          key as keyof MapFillPaint,
          value as never,
        )
      }
    }
    if (showLine && map.getLayer(lineLayerId)) {
      for (const [key, value] of Object.entries(mergedLinePaint)) {
        map.setPaintProperty(
          lineLayerId,
          key as keyof MapLinePaint,
          value as never,
        )
      }
    }
  }, [
    isLoaded,
    map,
    sourceId,
    fillLayerId,
    lineLayerId,
    showFill,
    showLine,
    mergedFillPaint,
    mergedLinePaint,
    beforeId,
  ])

  // Interaction handlers (bound to the fill layer).
  useEffect(() => {
    if (!isLoaded || !map || !interactive || !showFill) return

    let hoveredId: string | number | null = null

    const setHover = (next: string | number | null) => {
      if (next === hoveredId) return
      const sourceExists = !!map.getSource(sourceId)
      if (hoveredId != null && sourceExists) {
        map.setFeatureState(
          { id: hoveredId, source: sourceId },
          { hover: false },
        )
      }
      hoveredId = next
      if (next != null && sourceExists) {
        map.setFeatureState({ id: next, source: sourceId }, { hover: true })
      }
    }

    const handleMouseMove = (e: MapLibreGL.MapLayerMouseEvent) => {
      const feature = e.features?.[0]
      if (!feature) return
      map.getCanvas().style.cursor = "pointer"

      const featureId = feature.id
      if (featureId === hoveredId) return
      setHover(featureId ?? null)
      latestRef.current.onHover?.({
        feature: feature as unknown as MapGeoJSONFeature<P>,
        latitude: e.lngLat.lat,
        longitude: e.lngLat.lng,
        originalEvent: e,
      })
    }

    const handleMouseLeave = () => {
      setHover(null)
      map.getCanvas().style.cursor = ""
      latestRef.current.onHover?.(null)
    }

    const handleClick = (e: MapLibreGL.MapLayerMouseEvent) => {
      const feature = e.features?.[0]
      if (!feature) return
      latestRef.current.onClick?.({
        feature: feature as unknown as MapGeoJSONFeature<P>,
        latitude: e.lngLat.lat,
        longitude: e.lngLat.lng,
        originalEvent: e,
      })
    }

    map.on("mousemove", fillLayerId, handleMouseMove)
    map.on("mouseleave", fillLayerId, handleMouseLeave)
    map.on("click", fillLayerId, handleClick)

    return () => {
      map.off("mousemove", fillLayerId, handleMouseMove)
      map.off("mouseleave", fillLayerId, handleMouseLeave)
      map.off("click", fillLayerId, handleClick)
      setHover(null)
      map.getCanvas().style.cursor = ""
    }
  }, [isLoaded, map, fillLayerId, sourceId, interactive, showFill])

  return null
}

/** A single arc to render inside <MapArc data={...}>. */
type MapArcDatum = {
  /** Start coordinate as [longitude, latitude]. */
  from: [number, number]
  /** Unique identifier for this arc. Required for hover state tracking and event payloads. */
  id: string | number
  /** End coordinate as [longitude, latitude]. */
  to: [number, number]
}

/** Event payload passed to MapArc interaction callbacks. */
type MapArcEvent<T extends MapArcDatum = MapArcDatum> = {
  /** The arc datum that was hovered or clicked. */
  arc: T
  /** Latitude of the cursor at the time of the event. */
  latitude: number
  /** Longitude of the cursor at the time of the event. */
  longitude: number
  /** The underlying MapLibre mouse event for advanced use cases. */
  originalEvent: MapLibreGL.MapMouseEvent
}

type MapArcLinePaint = NonNullable<MapLibreGL.LineLayerSpecification["paint"]>
type MapArcLineLayout = NonNullable<MapLibreGL.LineLayerSpecification["layout"]>

type MapArcProps<T extends MapArcDatum = MapArcDatum> = {
  /** Optional MapLibre layer id to insert the arc layers before (z-order control). */
  beforeId?: string
  /**
   * How far each arc bows away from a straight line. `0` renders straight
   * lines; higher values bend further. Negative values bend to the opposite
   * side. Arcs are computed as a quadratic Bézier in lng/lat space; the
   * destination longitude is unwrapped relative to the origin so that arcs
   * cross the antimeridian via the shorter great-circle direction. (default: 0.2)
   */
  curvature?: number
  /** Array of arcs to render. Each arc must have a unique `id`. */
  data: T[]
  /**
   * Paint properties applied to the arc currently under the cursor. Each key
   * is merged into `paint` as a `case` expression keyed on per-feature hover
   * state, so only the hovered arc changes appearance.
   */
  hoverPaint?: MapArcLinePaint
  /** Optional unique identifier prefix for the arc source/layers. Auto-generated if not provided. */
  id?: string
  /** Whether arcs respond to mouse events (default: true). */
  interactive?: boolean
  /** MapLibre layout properties for the arc layer. Defaults to rounded joins/caps. */
  layout?: MapArcLineLayout
  /** Callback when an arc is clicked. */
  onClick?: (e: MapArcEvent<T>) => void
  /**
   * Callback fired when the hovered arc changes. Receives the cursor's
   * lng/lat at the moment of entry, and `null` when the cursor leaves the
   * last hovered arc.
   */
  onHover?: (e: MapArcEvent<T> | null) => void
  /**
   * MapLibre paint properties for the arc layer. Merged on top of sensible
   * defaults (`line-color: #4285F4`, `line-width: 2`, `line-opacity: 0.85`).
   * Any value can be a MapLibre expression for per-feature styling, every
   * field on each arc datum (besides `from`/`to`) is exposed via `["get", ...]`.
   */
  paint?: MapArcLinePaint
  /** Number of samples used to render each curve. Higher = smoother. (default: 64) */
  samples?: number
}

const DEFAULT_ARC_CURVATURE = 0.2
const DEFAULT_ARC_SAMPLES = 64
const ARC_HIT_MIN_WIDTH = 12
const ARC_HIT_PADDING = 6

const DEFAULT_ARC_PAINT: MapArcLinePaint = {
  "line-color": "#4285F4",
  "line-opacity": 0.85,
  "line-width": 2,
}

const DEFAULT_ARC_LAYOUT: MapArcLineLayout = {
  "line-cap": "round",
  "line-join": "round",
}

function buildArcCoordinates(
  from: [number, number],
  to: [number, number],
  curvature: number,
  samples: number,
): [number, number][] {
  const [x0, y0] = from
  const [xTo, y2] = to
  // Unwrap the destination longitude so |dx| <= 180. This makes arcs that
  // straddle the antimeridian (e.g. Tokyo -> San Francisco) bow the short way
  // across the Pacific instead of the long way around the globe. Resulting
  // longitudes may fall outside [-180, 180]; MapLibre renders them correctly
  // on the globe projection, and on mercator when world copies are enabled.
  const rawDx = xTo - x0
  const x2 = rawDx > 180 ? xTo - 360 : rawDx < -180 ? xTo + 360 : xTo
  const dx = x2 - x0
  const dy = y2 - y0
  const distance = Math.hypot(dx, dy)

  if (distance === 0 || curvature === 0) return [from, [x2, y2]]

  const mx = (x0 + x2) / 2
  const my = (y0 + y2) / 2
  const nx = -dy / distance
  const ny = dx / distance
  const offset = distance * curvature
  const cx = mx + nx * offset
  const cy = my + ny * offset

  const points: [number, number][] = []
  const segments = Math.max(2, Math.floor(samples))
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments
    const inv = 1 - t
    const x = inv * inv * x0 + 2 * inv * t * cx + t * t * x2
    const y = inv * inv * y0 + 2 * inv * t * cy + t * t * y2
    points.push([x, y])
  }
  return points
}

function MapArc<T extends MapArcDatum = MapArcDatum>({
  beforeId,
  curvature = DEFAULT_ARC_CURVATURE,
  data,
  hoverPaint,
  id: propId,
  interactive = true,
  layout,
  onClick,
  onHover,
  paint,
  samples = DEFAULT_ARC_SAMPLES,
}: MapArcProps<T>) {
  const { isLoaded, map } = useMap()
  const autoId = useId()
  const id = propId ?? autoId
  const sourceId = `arc-source-${id}`
  const layerId = `arc-layer-${id}`
  const hitLayerId = `arc-hit-layer-${id}`

  const mergedPaint = useMemo(
    () => mergeHoverPaint({ ...DEFAULT_ARC_PAINT, ...paint }, hoverPaint),
    [paint, hoverPaint],
  )
  const mergedLayout = useMemo(
    () => ({ ...DEFAULT_ARC_LAYOUT, ...layout }),
    [layout],
  )

  const hitWidth = useMemo(() => {
    const w = paint?.["line-width"] ?? DEFAULT_ARC_PAINT["line-width"]
    const base = typeof w === "number" ? w : ARC_HIT_MIN_WIDTH
    return Math.max(base + ARC_HIT_PADDING, ARC_HIT_MIN_WIDTH)
  }, [paint])

  const geoJSON = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({
      features: data.map((arc) => {
        const { from, to, ...properties } = arc
        return {
          geometry: {
            coordinates: buildArcCoordinates(from, to, curvature, samples),
            type: "LineString",
          },
          properties,
          type: "Feature",
        }
      }),
      type: "FeatureCollection",
    }),
    [data, curvature, samples],
  )

  const latestRef = useRef({ data, onClick, onHover })
  useEffect(() => {
    latestRef.current = { data, onClick, onHover }
  }, [data, onClick, onHover])

  // Add source and layers on mount.
  useEffect(() => {
    if (!isLoaded || !map) return

    map.addSource(sourceId, {
      data: geoJSON,
      promoteId: "id",
      type: "geojson",
    })

    map.addLayer(
      {
        id: hitLayerId,
        layout: DEFAULT_ARC_LAYOUT,
        paint: {
          "line-color": "rgba(0, 0, 0, 0)",
          "line-opacity": 1,
          "line-width": hitWidth,
        },
        source: sourceId,
        type: "line",
      },
      beforeId,
    )

    map.addLayer(
      {
        id: layerId,
        layout: mergedLayout,
        paint: mergedPaint,
        source: sourceId,
        type: "line",
      },
      beforeId,
    )

    return () => {
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId)
        if (map.getLayer(hitLayerId)) map.removeLayer(hitLayerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      } catch {
        // ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, map])

  // Sync features when data / curvature / samples change.
  useEffect(() => {
    if (!isLoaded || !map) return
    const source = map.getSource(sourceId) as
      | MapLibreGL.GeoJSONSource
      | undefined
    void source
      ?.setData(geoJSON)
      .catch((error) => console.error("Failed to update arc source:", error))
  }, [isLoaded, map, geoJSON, sourceId])

  // Sync paint/layout when they change.
  useEffect(() => {
    if (!isLoaded || !map || !map.getLayer(layerId)) return
    for (const [key, value] of Object.entries(mergedPaint)) {
      map.setPaintProperty(
        layerId,
        key as keyof MapArcLinePaint,
        value as never,
      )
    }
    for (const [key, value] of Object.entries(mergedLayout)) {
      map.setLayoutProperty(
        layerId,
        key as keyof MapArcLineLayout,
        value as never,
      )
    }
    if (map.getLayer(hitLayerId)) {
      map.setPaintProperty(hitLayerId, "line-width", hitWidth)
    }
  }, [isLoaded, map, layerId, hitLayerId, mergedPaint, mergedLayout, hitWidth])

  // Interaction handlers
  useEffect(() => {
    if (!isLoaded || !map || !interactive) return

    let hoveredId: string | number | null = null

    const setHover = (next: string | number | null) => {
      if (next === hoveredId) return
      const sourceExists = !!map.getSource(sourceId)
      if (hoveredId != null && sourceExists) {
        map.setFeatureState(
          { id: hoveredId, source: sourceId },
          { hover: false },
        )
      }
      hoveredId = next
      if (next != null && sourceExists) {
        map.setFeatureState({ id: next, source: sourceId }, { hover: true })
      }
    }

    const findArc = (featureId: string | number | undefined) =>
      featureId == null
        ? undefined
        : latestRef.current.data.find(
            (arc) => String(arc.id) === String(featureId),
          )

    const handleMouseMove = (e: MapLibreGL.MapLayerMouseEvent) => {
      const featureId = e.features?.[0]?.id as string | number | undefined
      if (featureId == null || featureId === hoveredId) return

      setHover(featureId)
      map.getCanvas().style.cursor = "pointer"

      const arc = findArc(featureId)
      if (arc) {
        latestRef.current.onHover?.({
          arc: arc as T,
          latitude: e.lngLat.lat,
          longitude: e.lngLat.lng,
          originalEvent: e,
        })
      }
    }

    const handleMouseLeave = () => {
      setHover(null)
      map.getCanvas().style.cursor = ""
      latestRef.current.onHover?.(null)
    }

    const handleClick = (e: MapLibreGL.MapLayerMouseEvent) => {
      const arc = findArc(e.features?.[0]?.id as string | number | undefined)
      if (!arc) return
      latestRef.current.onClick?.({
        arc: arc as T,
        latitude: e.lngLat.lat,
        longitude: e.lngLat.lng,
        originalEvent: e,
      })
    }

    map.on("mousemove", hitLayerId, handleMouseMove)
    map.on("mouseleave", hitLayerId, handleMouseLeave)
    map.on("click", hitLayerId, handleClick)

    return () => {
      map.off("mousemove", hitLayerId, handleMouseMove)
      map.off("mouseleave", hitLayerId, handleMouseLeave)
      map.off("click", hitLayerId, handleClick)
      setHover(null)
      map.getCanvas().style.cursor = ""
    }
  }, [isLoaded, map, hitLayerId, sourceId, interactive])

  return null
}

type MapClusterLayerProps<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
> = {
  /** Colors for cluster circles: [small, medium, large] based on point count (default: ["#3b82f6", "#1d4ed8", "#1e3a8a"]) */
  clusterColors?: [string, string, string]
  /** Maximum zoom level to cluster points on (default: 14) */
  clusterMaxZoom?: number
  /** Radius of each cluster when clustering points in pixels (default: 50) */
  clusterRadius?: number
  /** Point count thresholds for color/size steps: [medium, large] (default: [100, 750]) */
  clusterThresholds?: [number, number]
  /** GeoJSON FeatureCollection data or URL to fetch GeoJSON from */
  data: string | GeoJSON.FeatureCollection<GeoJSON.Point, P>
  /** Callback when a cluster is clicked. If not provided, zooms into the cluster */
  onClusterClick?: (
    clusterId: number,
    coordinates: [number, number],
    pointCount: number,
  ) => void
  /** Callback when an unclustered point is clicked */
  onPointClick?: (
    feature: GeoJSON.Feature<GeoJSON.Point, P>,
    coordinates: [number, number],
  ) => void
  /** Color for unclustered individual points (default: "#3b82f6") */
  pointColor?: string
}

const DEFAULT_CLUSTER_COLORS: [string, string, string] = [
  "#3b82f6",
  "#1d4ed8",
  "#1e3a8a",
]
const DEFAULT_CLUSTER_THRESHOLDS: [number, number] = [100, 750]

function MapClusterLayer<
  P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties,
>({
  clusterColors = DEFAULT_CLUSTER_COLORS,
  clusterMaxZoom = 14,
  clusterRadius = 50,
  clusterThresholds = DEFAULT_CLUSTER_THRESHOLDS,
  data,
  onClusterClick,
  onPointClick,
  pointColor = "#3b82f6",
}: MapClusterLayerProps<P>) {
  const { isLoaded, map } = useMap()
  const id = useId()
  const sourceId = `cluster-source-${id}`
  const clusterLayerId = `clusters-${id}`
  const clusterCountLayerId = `cluster-count-${id}`
  const unclusteredLayerId = `unclustered-point-${id}`

  const stylePropsRef = useRef({
    clusterColors,
    clusterThresholds,
    pointColor,
  })

  // Add source and layers on mount
  useEffect(() => {
    if (!isLoaded || !map) return

    // Add clustered GeoJSON source
    map.addSource(sourceId, {
      cluster: true,
      clusterMaxZoom,
      clusterRadius,
      data,
      type: "geojson",
    })

    // Add cluster circles layer
    map.addLayer({
      filter: ["has", "point_count"],
      id: clusterLayerId,
      paint: {
        "circle-color": [
          "step",
          ["get", "point_count"],
          clusterColors[0],
          clusterThresholds[0],
          clusterColors[1],
          clusterThresholds[1],
          clusterColors[2],
        ],
        "circle-opacity": 0.85,
        "circle-radius": [
          "step",
          ["get", "point_count"],
          20,
          clusterThresholds[0],
          30,
          clusterThresholds[1],
          40,
        ],
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 0.75,
      },
      source: sourceId,
      type: "circle",
    })

    // Add cluster count text layer
    map.addLayer({
      filter: ["has", "point_count"],
      id: clusterCountLayerId,
      layout: {
        "text-field": "{point_count_abbreviated}",
        "text-font": ["Open Sans Semibold"],
        "text-size": 12,
      },
      paint: {
        "text-color": "#fff",
      },
      source: sourceId,
      type: "symbol",
    })

    // Add unclustered point layer
    map.addLayer({
      filter: ["!", ["has", "point_count"]],
      id: unclusteredLayerId,
      paint: {
        "circle-color": pointColor,
        "circle-radius": 5,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
      source: sourceId,
      type: "circle",
    })

    return () => {
      try {
        if (map.getLayer(clusterCountLayerId))
          map.removeLayer(clusterCountLayerId)
        if (map.getLayer(unclusteredLayerId))
          map.removeLayer(unclusteredLayerId)
        if (map.getLayer(clusterLayerId)) map.removeLayer(clusterLayerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)
      } catch {
        // ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, map, sourceId])

  // Update source data when data prop changes (only for non-URL data)
  useEffect(() => {
    if (!isLoaded || !map || typeof data === "string") return

    const source = map.getSource(sourceId) as MapLibreGL.GeoJSONSource
    if (source) {
      void source
        .setData(data)
        .catch((error) =>
          console.error("Failed to update cluster source:", error),
        )
    }
  }, [isLoaded, map, data, sourceId])

  // Update layer styles when props change
  useEffect(() => {
    if (!isLoaded || !map) return

    const prev = stylePropsRef.current
    const colorsChanged =
      prev.clusterColors !== clusterColors ||
      prev.clusterThresholds !== clusterThresholds

    // Update cluster layer colors and sizes
    if (map.getLayer(clusterLayerId) && colorsChanged) {
      map.setPaintProperty(clusterLayerId, "circle-color", [
        "step",
        ["get", "point_count"],
        clusterColors[0],
        clusterThresholds[0],
        clusterColors[1],
        clusterThresholds[1],
        clusterColors[2],
      ])
      map.setPaintProperty(clusterLayerId, "circle-radius", [
        "step",
        ["get", "point_count"],
        20,
        clusterThresholds[0],
        30,
        clusterThresholds[1],
        40,
      ])
    }

    // Update unclustered point layer color
    if (map.getLayer(unclusteredLayerId) && prev.pointColor !== pointColor) {
      map.setPaintProperty(unclusteredLayerId, "circle-color", pointColor)
    }

    stylePropsRef.current = { clusterColors, clusterThresholds, pointColor }
  }, [
    isLoaded,
    map,
    clusterLayerId,
    unclusteredLayerId,
    clusterColors,
    clusterThresholds,
    pointColor,
  ])

  // Handle click events
  useEffect(() => {
    if (!isLoaded || !map) return

    // Cluster click handler - zoom into cluster
    const handleClusterClick = async (
      e: MapLibreGL.MapMouseEvent & {
        features?: MapLibreGL.MapGeoJSONFeature[]
      },
    ) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: [clusterLayerId],
      })
      if (!features.length) return

      const feature = features[0]
      const clusterId = feature.properties?.cluster_id as number
      const pointCount = feature.properties?.point_count as number
      const coordinates = (feature.geometry as GeoJSON.Point).coordinates as [
        number,
        number,
      ]

      if (onClusterClick) {
        onClusterClick(clusterId, coordinates, pointCount)
      } else {
        // Default behavior: zoom to cluster expansion zoom
        const source = map.getSource(sourceId) as MapLibreGL.GeoJSONSource
        const zoom = await source.getClusterExpansionZoom(clusterId)
        map.easeTo({
          center: coordinates,
          zoom,
        })
      }
    }

    // Unclustered point click handler
    const handlePointClick = (
      e: MapLibreGL.MapMouseEvent & {
        features?: MapLibreGL.MapGeoJSONFeature[]
      },
    ) => {
      if (!onPointClick || !e.features?.length) return

      const feature = e.features[0]
      const coordinates = (
        feature.geometry as GeoJSON.Point
      ).coordinates.slice() as [number, number]

      // Handle world copies
      while (Math.abs(e.lngLat.lng - coordinates[0]) > 180) {
        coordinates[0] += e.lngLat.lng > coordinates[0] ? 360 : -360
      }

      onPointClick(
        feature as unknown as GeoJSON.Feature<GeoJSON.Point, P>,
        coordinates,
      )
    }

    // Cursor style handlers
    const handleMouseEnterCluster = () => {
      map.getCanvas().style.cursor = "pointer"
    }
    const handleMouseLeaveCluster = () => {
      map.getCanvas().style.cursor = ""
    }
    const handleMouseEnterPoint = () => {
      if (onPointClick) {
        map.getCanvas().style.cursor = "pointer"
      }
    }
    const handleMouseLeavePoint = () => {
      map.getCanvas().style.cursor = ""
    }

    map.on("click", clusterLayerId, handleClusterClick)
    map.on("click", unclusteredLayerId, handlePointClick)
    map.on("mouseenter", clusterLayerId, handleMouseEnterCluster)
    map.on("mouseleave", clusterLayerId, handleMouseLeaveCluster)
    map.on("mouseenter", unclusteredLayerId, handleMouseEnterPoint)
    map.on("mouseleave", unclusteredLayerId, handleMouseLeavePoint)

    return () => {
      map.off("click", clusterLayerId, handleClusterClick)
      map.off("click", unclusteredLayerId, handlePointClick)
      map.off("mouseenter", clusterLayerId, handleMouseEnterCluster)
      map.off("mouseleave", clusterLayerId, handleMouseLeaveCluster)
      map.off("mouseenter", unclusteredLayerId, handleMouseEnterPoint)
      map.off("mouseleave", unclusteredLayerId, handleMouseLeavePoint)
    }
  }, [
    isLoaded,
    map,
    clusterLayerId,
    unclusteredLayerId,
    sourceId,
    onClusterClick,
    onPointClick,
  ])

  return null
}

export {
  Map,
  useMap,
  MapMarker,
  MarkerContent,
  MarkerPopup,
  MarkerTooltip,
  MarkerLabel,
  MapPopup,
  MapControls,
  MapRoute,
  RouteProgress,
  RouteMarker,
  MapArc,
  MapGeoJSON,
  MapClusterLayer,
}

export type {
  MapRef,
  MapViewport,
  MapStyleOption,
  MapArcDatum,
  MapArcEvent,
  MapGeoJSONData,
  MapGeoJSONFeature,
  MapGeoJSONEvent,
  MapProps,
  MapMarkerProps,
  MarkerContentProps,
  MarkerPopupProps,
  MarkerTooltipProps,
  MarkerLabelProps,
  MapControlsProps,
  MapPopupProps,
  MapRouteProps,
  RouteProgressProps,
  RouteMarkerProps,
  RouteAnchor,
  MapArcProps,
  MapGeoJSONProps,
  MapClusterLayerProps,
}
