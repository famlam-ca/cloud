import type { Icon } from "@tabler/icons-react"
import {
  IconApi,
  IconArrowUpRight,
  IconBook2,
  IconHeartHandshake,
} from "@tabler/icons-react"

import { getApiVersion, getBaseUrl } from "@/lib/utils"

interface HelpLink {
  description: string
  href: string
  icon: Icon
  title: string
}

const HELP_LINKS: HelpLink[] = [
  {
    description: "Every HHN service, from streaming to compute.",
    href: "https://hub.famlam.ca",
    icon: IconHeartHandshake,
    title: "HHN Hub",
  },
  {
    description: "Guides for HHN services and more.",
    href: "https://wiki.famlam.ca",
    icon: IconBook2,
    title: "Wiki",
  },
  {
    description: "REST API docs for developers.",
    href: `${getBaseUrl()}/api/v${getApiVersion()}`,
    icon: IconApi,
    title: "API docs",
  },
]

export function OverviewHelpLinks() {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground px-1 text-sm font-medium">
        Help and resources
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        {HELP_LINKS.map(({ description, href, icon: LinkIcon, title }) => (
          <a
            className="group/help bg-card @container ring-foreground/5 hover:ring-primary/30 flex items-start gap-3 rounded-xl p-4 shadow-sm ring-1 transition-shadow hover:shadow-md"
            href={href}
            key={title}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span className="bg-primary/10 text-primary hidden @3xs:flex size-9 shrink-0 items-center justify-center rounded-lg">
              <LinkIcon className="size-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{title}</span>
              <span className="text-muted-foreground block text-xs">
                {description}
              </span>
            </span>
            <IconArrowUpRight className="text-muted-foreground hidden @2xs:block size-4 shrink-0 transition-transform group-hover/help:translate-x-0.5 group-hover/help:-translate-y-0.5" />
          </a>
        ))}
      </div>
    </section>
  )
}
