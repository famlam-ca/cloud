import type { Metadata } from "next"
import { notFound } from "next/navigation"

import type { QueueJobState, QueueSlug } from "@/modules/admin/queues/registry"
import { QUEUES, QUEUE_JOB_STATES } from "@/modules/admin/queues/registry"
import { QueueJobs } from "@/modules/admin/ui/infra/queue-jobs"

function isQueueSlug(value: string): value is QueueSlug {
  return value in QUEUES
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/infra/queues/[queue]">): Promise<Metadata> {
  const { queue } = await params
  return { title: isQueueSlug(queue) ? QUEUES[queue].label : "Queue" }
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/infra/queues/[queue]">) {
  const { queue } = await params
  const { state } = await searchParams
  if (!isQueueSlug(queue)) notFound()

  const initialState = QUEUE_JOB_STATES.includes(state as QueueJobState)
    ? (state as QueueJobState)
    : "failed"

  return <QueueJobs initialState={initialState} queue={queue} />
}
