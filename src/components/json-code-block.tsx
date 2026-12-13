"use client"

import { cn } from "cn"

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block"
import { useHighlightedCode } from "@/hooks/use-highlighted-code"

export function JsonCodeBlock({
  className,
  contentClassName,
  value,
}: {
  className?: string
  contentClassName?: string
  value: unknown
}) {
  const json = JSON.stringify(value, null, 2) ?? "undefined"
  const lines = useHighlightedCode(json, "json")

  return (
    <CodeBlock className={className} size="sm">
      <CodeBlockActions>
        <CodeBlockCopyButton value={json} />
      </CodeBlockActions>
      <CodeBlockContent className={cn("pe-10", contentClassName)} wrap>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}
