"use client"

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block"
import { useHighlightedCode } from "@/hooks/use-highlighted-code"

import { buildTemplateCommand } from "../../helpers/template-command"

export function TemplateCommandBlock(
  props: Parameters<typeof buildTemplateCommand>[0],
) {
  const command = buildTemplateCommand(props)
  const lines = useHighlightedCode(command, "bash")

  return (
    <CodeBlock size="sm">
      <CodeBlockActions>
        <CodeBlockCopyButton value={command} />
      </CodeBlockActions>
      <CodeBlockContent className="max-h-72 pe-10" wrap>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}
