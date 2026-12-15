import type { Icon } from "@tabler/icons-react"
import {
  IconApi,
  IconArrowUpRight,
  IconBook2,
  IconHeartHandshake,
} from "@tabler/icons-react"

import { API_PATH } from "@/constants/api"
import { getBaseUrl } from "@/lib/utils"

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
    href: `${getBaseUrl()}${API_PATH}`,
    icon: IconApi,
    title: "API docs",
  },
]

export function OverviewHelpLinks() {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-sm font-medium text-muted-foreground">
        Help and resources
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        {HELP_LINKS.map(({ description, href, icon: LinkIcon, title }) => (
          <a
            className="group/help @container flex items-start gap-3 rounded-xl bg-card p-4 shadow-lg ring-1 ring-foreground/5 transition-shadow hover:shadow-xl hover:ring-primary/30"
            href={href}
            key={title}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary @3xs:flex">
              <LinkIcon className="size-4.5" />
            </span>
            <span className="flex-1">
              <span className="block font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">
                {description}
              </span>
            </span>
            <IconArrowUpRight className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover/help:translate-x-0.5 group-hover/help:-translate-y-0.5 @2xs:block" />
          </a>
        ))}
      </div>
    </section>
  )
}
