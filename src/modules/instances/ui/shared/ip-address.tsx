"use client"

import { IconCheck, IconCopy, IconEye, IconEyeOff } from "@tabler/icons-react"
import { cn } from "cn"
import { GlobeIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { useRevealOnClick } from "@/hooks/use-reveal-on-click"

interface IPAddressProps {
  className?: string
  ipAddress: string
  showGlobe?: boolean
}

/**
 * An IP address that stays hidden until the user reveals it (for screen
 * sharing and shoulder surfing). Copying works without revealing it.
 */
export function IPAddress({
  className,
  ipAddress,
  showGlobe = true,
}: IPAddressProps) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()
  const { getDisplayText, handleReveal, isRevealed } = useRevealOnClick()

  return (
    <span
      className={cn("group/ip inline-flex items-center gap-0.5", className)}
    >
      {showGlobe && (
        <GlobeIcon aria-hidden className="mr-1.5 size-4 text-primary" />
      )}
      <button
        aria-label={isRevealed ? "Hide IP address" : "Show IP address"}
        aria-pressed={isRevealed}
        className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={handleReveal}
        title={isRevealed ? "Hide" : "Click to reveal"}
        type="button"
      >
        <span
          className={cn(
            "text-left font-mono text-sm tabular-nums",
            !isRevealed && "text-muted-foreground",
          )}
        >
          {getDisplayText(ipAddress)}
        </span>
        {isRevealed ? (
          <IconEyeOff aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <IconEye aria-hidden className="size-3.5 text-muted-foreground" />
        )}
      </button>
      <Button
        aria-label="Copy IP address"
        className={cn(
          "opacity-0 group-hover/ip:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
          isCopied && "opacity-100",
        )}
        onClick={() => copyToClipboard(ipAddress)}
        size="icon-xs"
        variant="ghost"
      >
        {isCopied ? <IconCheck className="text-green-500" /> : <IconCopy />}
      </Button>
    </span>
  )
}
