"use client"

import { IconCheck, IconCopy, IconEye, IconEyeOff } from "@tabler/icons-react"
import { cn } from "cn"
import { GlobeIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { useRevealOnClick } from "@/hooks/use-reveal-on-click"

interface IPAddressProps {
  /** Keep the copy button visible instead of showing it on hover. */
  alwaysShowCopy?: boolean
  className?: string
  ipAddress: string
  showGlobe?: boolean
  size?: "default" | "sm"
}

export function IPAddress({
  alwaysShowCopy = false,
  className,
  ipAddress,
  showGlobe = true,
  size = "default",
}: IPAddressProps) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()
  const { getDisplayText, handleReveal, isRevealed } = useRevealOnClick()
  const isSmall = size === "sm"

  const copyButton = (
    <Button
      aria-label="Copy IP address"
      className={cn(
        alwaysShowCopy
          ? "text-muted-foreground"
          : "opacity-0 group-hover/ip:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
        isCopied && "opacity-100",
        isSmall && "size-5",
      )}
      onClick={() => copyToClipboard(ipAddress)}
      size="icon-xs"
      variant="ghost"
    >
      {isCopied ? <IconCheck className="text-green-500" /> : <IconCopy />}
    </Button>
  )

  return (
    <span
      className={cn("group/ip inline-flex items-center gap-0.5", className)}
    >
      {showGlobe && (
        <GlobeIcon aria-hidden className="mr-1.5 size-4 text-primary" />
      )}
      {isSmall && copyButton}
      <button
        aria-label={isRevealed ? "Hide IP address" : "Show IP address"}
        aria-pressed={isRevealed}
        className={cn(
          "inline-flex items-center rounded-md text-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
          isSmall ? "h-5 gap-1 px-1" : "h-7 gap-1.5 px-1.5",
        )}
        onClick={handleReveal}
        title={isRevealed ? "Hide" : "Click to reveal"}
        type="button"
      >
        <span
          className={cn(
            "text-left font-mono tabular-nums",
            isSmall ? "text-xs" : "text-sm",
            !isRevealed && "text-muted-foreground",
          )}
        >
          {getDisplayText(ipAddress)}
        </span>
        {isRevealed ? (
          <IconEyeOff
            aria-hidden
            className={cn(
              "text-muted-foreground",
              isSmall ? "size-3" : "size-3.5",
            )}
          />
        ) : (
          <IconEye
            aria-hidden
            className={cn(
              "text-muted-foreground",
              isSmall ? "size-3" : "size-3.5",
            )}
          />
        )}
      </button>
      {!isSmall && copyButton}
    </span>
  )
}
