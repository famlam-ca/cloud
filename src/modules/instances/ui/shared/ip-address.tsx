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
        <GlobeIcon aria-hidden className="text-primary mr-1.5 size-4" />
      )}
      <button
        aria-label={isRevealed ? "Hide IP address" : "Show IP address"}
        aria-pressed={isRevealed}
        className="hover:bg-muted focus-visible:ring-ring/50 text-foreground inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 transition-colors outline-none focus-visible:ring-[3px]"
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
          <IconEyeOff aria-hidden className="text-muted-foreground size-3.5" />
        ) : (
          <IconEye aria-hidden className="text-muted-foreground size-3.5" />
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
