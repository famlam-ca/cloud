/** Renders a roadmap title, turning `backtick` spans into inline code. */
export function RichTitle({ title }: { title: string }) {
  return title.split("`").map((text, index) =>
    index % 2 === 1 ? (
      <code
        className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.85em] font-medium text-foreground"
        key={index}
      >
        {text}
      </code>
    ) : (
      text
    ),
  )
}
