import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"

import { Icons } from "@/components/icons"
import { ThemeToggle } from "@/components/theme-toggle"
import { APP_NAME } from "@/constants/app"
import { Roadmap } from "@/modules/roadmap/ui/roadmap"

export const dynamic = "force-static"

export const metadata: Metadata = {
  description: "Things that have shipped and stuff in the works.",
  title: "Roadmap",
}

export default function Page() {
  return (
    <div className="bg-background relative isolate min-h-svh">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-30 scale-105"
      >
        <Image
          alt=""
          className="size-full object-cover opacity-90 blur-[7px] saturate-[0.3] dark:hidden"
          height={1080}
          src="/images/dashboards-1.webp"
          width={19220}
        />
        <Image
          alt=""
          className="hidden size-full object-cover opacity-90 blur-[7px] saturate-[0.3] dark:block"
          height={1080}
          src="/images/dashboards-1-dark.webp"
          width={19220}
        />
      </div>
      <div
        aria-hidden="true"
        className="bg-muted/80 dark:bg-background/85 pointer-events-none fixed inset-0 -z-20"
      />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link
          className="focus-visible:ring-ring/50 flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-3"
          href="/"
        >
          <Icons.logo className="size-6" />
          <span className="text-base font-semibold tracking-tight">
            {APP_NAME}
          </span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pt-8 pb-24 sm:px-6 sm:pt-12">
        <Roadmap />
      </main>
    </div>
  )
}
