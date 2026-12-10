/** Renders a roadmap title, turning `backtick` spans into inline code. */
export function RichTitle({ title }: { title: string }) {
  return title.split("`").map((text, index) =>
    index % 2 === 1 ? (
      <code
        className="bg-muted text-foreground rounded-sm px-1 py-0.5 font-mono text-[0.85em] font-medium"
        key={index}
      >
        {text}
      </code>
    ) : (
      text
    ),
  )
}
