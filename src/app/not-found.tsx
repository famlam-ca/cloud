import type { Metadata } from "next"

import { NotFoundButtons } from "@/components/not-found-buttons"
import { APP_NAME } from "@/constants/app"

export const metadata: Metadata = {
  description: "The page you are looking for does not exist.",
  title: {
    absolute: "404 - Not Found",
  },
}

export default function NotFound() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-6 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] mask-[radial-gradient(ellipse_at_center,black_20%,transparent_75%)] bg-size-[5rem_5rem] opacity-60"
      />

      <div className="relative w-full max-w-2xl text-center">
        <div className="mb-8 flex items-center justify-center gap-4 font-mono text-xs tracking-[0.24em] text-muted-foreground uppercase">
          <span className="h-px w-10 bg-primary/60" />
          <span>Looks like you&apos;re lost</span>
          <span className="h-px w-10 bg-primary/60" />
        </div>

        <p className="font-mono text-[clamp(7rem,24vw,13rem)] leading-[0.8] font-bold text-primary/20">
          404
        </p>
        <div className="relative -mt-5 sm:-mt-8">
          <h1 className="text-3xl sm:text-4xl">This page does not exist</h1>
          <p className="mx-auto mt-5 max-w-md text-lg text-balance text-muted-foreground md:text-pretty">
            The page you are looking for does not exist on {APP_NAME}.
          </p>
          <NotFoundButtons />
        </div>
      </div>
    </main>
  )
}
