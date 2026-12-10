"use client"

import { cn } from "cn"
import * as React from "react"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { useControllableState } from "@/hooks/use-controllable"
import type { Breakpoint } from "@/hooks/use-media-query"
import { useIsBreakpoint } from "@/hooks/use-media-query"

type Variant = "default" | "alert"

interface ResponsiveDialogContextValue {
  close: () => void
  isMobile: boolean
  showSwipeHandle: boolean
  variant: Variant
}

const ResponsiveDialogContext =
  React.createContext<ResponsiveDialogContextValue | null>(null)

function useResponsiveDialogContext(
  component: string,
): ResponsiveDialogContextValue {
  const ctx = React.useContext(ResponsiveDialogContext)
  if (!ctx) {
    throw new Error(`<${component}> must be used within <ResponsiveDialog>`)
  }
  return ctx
}

/** Read the dialog's mode (`isMobile`, `variant`) or `close()` it from inside. */
function useResponsiveDialog() {
  return useResponsiveDialogContext("useResponsiveDialog")
}

interface ResponsiveDialogProps
  extends
    Omit<
      React.ComponentProps<typeof Dialog>,
      "children" | "disablePointerDismissal" | "handle" | "onOpenChange"
    >,
    Pick<React.ComponentProps<typeof Drawer>, "snapPoints" | "swipeDirection"> {
  /** Below this width the drawer is used. Defaults to `md`. */
  breakpoint?: Breakpoint | number
  children: React.ReactNode
  defaultOpen?: boolean
  /**
   * Close when clicking outside. Defaults to `true`, or `false` for alerts.
   * Swiping the drawer down still closes it; block that in `onOpenChange`.
   */
  dismissible?: boolean
  onOpenChange?: (open: boolean) => void
  open?: boolean
  /** Show the grab handle on the drawer. Defaults to `true`. */
  showSwipeHandle?: boolean
  variant?: Variant
}

function ResponsiveDialog({
  breakpoint = "md",
  children,
  defaultOpen = false,
  dismissible,
  onOpenChange,
  open: openProp,
  showSwipeHandle = true,
  snapPoints,
  swipeDirection,
  variant = "default",
  ...props
}: ResponsiveDialogProps) {
  const isMobile = useIsBreakpoint(breakpoint)
  const [open, setOpen] = useControllableState({
    defaultProp: defaultOpen,
    onChange: onOpenChange,
    prop: openProp,
  })
  const close = React.useCallback(() => setOpen(false), [setOpen])
  const context = React.useMemo(
    () => ({ close, isMobile, showSwipeHandle, variant }),
    [close, isMobile, showSwipeHandle, variant],
  )

  const disablePointerDismissal = !(dismissible ?? variant !== "alert")

  let root: React.ReactNode
  if (isMobile) {
    root = (
      <Drawer
        data-slot="responsive-dialog"
        disablePointerDismissal={disablePointerDismissal}
        onOpenChange={setOpen}
        open={open}
        showSwipeHandle={showSwipeHandle}
        snapPoints={snapPoints}
        swipeDirection={swipeDirection}
        {...props}
      >
        {children}
      </Drawer>
    )
  } else if (variant === "alert") {
    const { modal: _modal, ...alertProps } = props
    root = (
      <AlertDialog
        data-slot="responsive-dialog"
        onOpenChange={setOpen}
        open={open}
        {...alertProps}
      >
        {children}
      </AlertDialog>
    )
  } else {
    root = (
      <Dialog
        data-slot="responsive-dialog"
        disablePointerDismissal={disablePointerDismissal}
        onOpenChange={setOpen}
        open={open}
        {...props}
      >
        {children}
      </Dialog>
    )
  }

  return (
    <ResponsiveDialogContext.Provider value={context}>
      {root}
    </ResponsiveDialogContext.Provider>
  )
}

type TriggerProps = React.ComponentProps<typeof AlertDialogTrigger> &
  React.ComponentProps<typeof DialogTrigger> &
  React.ComponentProps<typeof DrawerTrigger>

function ResponsiveDialogTrigger(props: TriggerProps) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogTrigger",
  )
  const Trigger = isMobile
    ? DrawerTrigger
    : variant === "alert"
      ? AlertDialogTrigger
      : DialogTrigger
  return <Trigger data-slot="responsive-dialog-trigger" {...props} />
}

type CloseProps = React.ComponentProps<typeof DialogClose> &
  React.ComponentProps<typeof DrawerClose>

/** Unstyled close. Pass `render` to choose the element. */
function ResponsiveDialogClose(props: CloseProps) {
  const { isMobile } = useResponsiveDialogContext("ResponsiveDialogClose")
  // AlertDialog.Close is Dialog.Close, so this covers both desktop variants.
  const Close = isMobile ? DrawerClose : DialogClose
  return <Close data-slot="responsive-dialog-close" {...props} />
}

/** Close rendered as an outline button. */
function ResponsiveDialogCancel({
  size = "default",
  variant = "outline",
  ...props
}: CloseProps & Pick<React.ComponentProps<typeof Button>, "size" | "variant">) {
  const { isMobile } = useResponsiveDialogContext("ResponsiveDialogCancel")
  const Close = isMobile ? DrawerClose : DialogClose
  return (
    <Close
      data-slot="responsive-dialog-cancel"
      render={<Button size={size} variant={variant} />}
      {...props}
    />
  )
}

interface ActionProps extends React.ComponentProps<typeof Button> {
  /**
   * Close the dialog after `onClick` unless it called `preventDefault()`.
   * Off by default so async actions can keep it open while pending and close
   * it themselves on success.
   */
  closeOnClick?: boolean
}

function ResponsiveDialogAction({
  closeOnClick = false,
  onClick,
  ...props
}: ActionProps) {
  const { close } = useResponsiveDialogContext("ResponsiveDialogAction")
  return (
    <Button
      data-slot="responsive-dialog-action"
      onClick={(e) => {
        onClick?.(e)
        if (closeOnClick && !e.defaultPrevented) close()
      }}
      {...props}
    />
  )
}

const CONTENT_SIZE_CLASSNAME = {
  "2xl": "sm:max-w-2xl",
  full: "sm:max-w-[calc(100%-2rem)]",
  lg: "sm:max-w-lg",
  md: "sm:max-w-md",
  sm: "sm:max-w-sm",
  xl: "sm:max-w-xl",
} as const

type ContentSize = keyof typeof CONTENT_SIZE_CLASSNAME

interface ResponsiveDialogContentProps {
  alertDialogProps?: Omit<
    React.ComponentProps<typeof AlertDialogContent>,
    "className" | "children" | "size"
  >
  children: React.ReactNode
  /** Applied in both modes. */
  className?: string
  /** Applied only to the desktop dialog. */
  desktopClassName?: string
  dialogProps?: Omit<
    React.ComponentProps<typeof DialogContent>,
    "children" | "className" | "showCloseButton"
  >
  drawerProps?: Omit<
    React.ComponentProps<typeof DrawerContent>,
    "children" | "className"
  >
  /** Applied only to the mobile drawer. */
  mobileClassName?: string
  /** Corner X on the desktop dialog (not alerts; the drawer swipes). */
  showCloseButton?: boolean
  /** Desktop width. The drawer is always full width. */
  size?: ContentSize
}

// Flex instead of grid so `ResponsiveDialogBody` can scroll inside the
// viewport-capped dialog.
const DESKTOP_CONTENT_CLASSNAME = "flex max-h-[calc(100dvh-2rem)] flex-col"

function ResponsiveDialogContent({
  alertDialogProps,
  children,
  className,
  desktopClassName,
  dialogProps,
  drawerProps,
  mobileClassName,
  showCloseButton = false,
  size = "md",
}: ResponsiveDialogContentProps) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogContent",
  )

  if (isMobile) {
    return (
      <DrawerContent
        className={cn(className, mobileClassName)}
        data-slot="responsive-dialog-content"
        data-variant={variant}
        {...drawerProps}
      >
        {children}
      </DrawerContent>
    )
  }

  if (variant === "alert") {
    return (
      <AlertDialogContent
        className={cn(
          DESKTOP_CONTENT_CLASSNAME,
          CONTENT_SIZE_CLASSNAME[size],
          className,
          desktopClassName,
        )}
        data-variant={variant}
        size="auto"
        {...alertDialogProps}
      >
        {children}
      </AlertDialogContent>
    )
  }

  return (
    <DialogContent
      className={cn(
        DESKTOP_CONTENT_CLASSNAME,
        CONTENT_SIZE_CLASSNAME[size],
        className,
        desktopClassName,
      )}
      data-variant={variant}
      showCloseButton={showCloseButton}
      {...dialogProps}
    >
      {children}
    </DialogContent>
  )
}

/**
 * Wraps header, body and footer in a `<form>` without becoming a layout box,
 * so Enter submits and the footer's `type="submit"` button works.
 */
function ResponsiveDialogForm({
  className,
  ...props
}: React.ComponentProps<"form">) {
  return (
    <form
      className={cn("contents", className)}
      data-slot="responsive-dialog-form"
      {...props}
    />
  )
}

function ResponsiveDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobile, showSwipeHandle, variant } = useResponsiveDialogContext(
    "ResponsiveDialogHeader",
  )

  if (isMobile) {
    return (
      <div
        className={cn(
          "flex shrink-0 flex-col gap-1.5 px-6 pb-4",
          showSwipeHandle ? "pt-4" : "pt-6",
          variant === "alert" ? "items-center text-center" : "text-left",
          className,
        )}
        data-slot="responsive-dialog-header"
        {...props}
      />
    )
  }

  const Header = variant === "alert" ? AlertDialogHeader : DialogHeader
  return (
    <Header
      className={cn("shrink-0", className)}
      data-slot="responsive-dialog-header"
      {...props}
    />
  )
}

/**
 * The scrollable middle. Header and footer stay put while this scrolls. The
 * padding leaves room for focus rings.
 */
function ResponsiveDialogBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobile } = useResponsiveDialogContext("ResponsiveDialogBody")
  return (
    <div
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain",
        isMobile ? "-mt-1 px-6 pt-1 pb-4" : "-mx-6 -my-1 px-6 py-1",
        className,
      )}
      data-slot="responsive-dialog-body"
      {...props}
    />
  )
}

function ResponsiveDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogFooter",
  )

  if (isMobile) {
    // Stacked full-width buttons, primary (last in source) on top, clear of
    // the home indicator.
    return (
      <div
        className={cn(
          "mt-auto flex shrink-0 flex-col-reverse gap-2 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          className,
        )}
        data-slot="responsive-dialog-footer"
        {...props}
      />
    )
  }

  const Footer = variant === "alert" ? AlertDialogFooter : DialogFooter
  return (
    <Footer
      className={cn("shrink-0", className)}
      data-slot="responsive-dialog-footer"
      {...props}
    />
  )
}

const MEDIA_VARIANT_CLASSNAME = {
  default: "bg-muted",
  destructive:
    "bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive",
  primary: "bg-primary/10 text-primary",
} as const

/** Icon tile above the title, mainly for alert confirmations. */
function ResponsiveDialogMedia({
  className,
  variant: mediaVariant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: keyof typeof MEDIA_VARIANT_CLASSNAME
}) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogMedia",
  )

  if (!isMobile && variant === "alert") {
    return (
      <AlertDialogMedia
        className={cn(MEDIA_VARIANT_CLASSNAME[mediaVariant], className)}
        {...props}
      />
    )
  }

  return (
    <div
      className={cn(
        "mb-2 inline-flex size-12 shrink-0 items-center justify-center rounded-xl *:[svg:not([class*='size-'])]:size-6",
        MEDIA_VARIANT_CLASSNAME[mediaVariant],
        className,
      )}
      data-slot="responsive-dialog-media"
      {...props}
    />
  )
}

function ResponsiveDialogTitle(
  props: React.ComponentProps<typeof AlertDialogTitle> &
    React.ComponentProps<typeof DialogTitle> &
    React.ComponentProps<typeof DrawerTitle>,
) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogTitle",
  )
  const Title = isMobile
    ? DrawerTitle
    : variant === "alert"
      ? AlertDialogTitle
      : DialogTitle
  return <Title data-slot="responsive-dialog-title" {...props} />
}

function ResponsiveDialogDescription(
  props: React.ComponentProps<typeof AlertDialogDescription> &
    React.ComponentProps<typeof DialogDescription> &
    React.ComponentProps<typeof DrawerDescription>,
) {
  const { isMobile, variant } = useResponsiveDialogContext(
    "ResponsiveDialogDescription",
  )
  const Description = isMobile
    ? DrawerDescription
    : variant === "alert"
      ? AlertDialogDescription
      : DialogDescription
  return <Description data-slot="responsive-dialog-description" {...props} />
}

export {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  useResponsiveDialog,
}
