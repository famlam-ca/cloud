import { formatDate, formatDistanceToNowStrict } from "date-fns"

import { PageBody, PageHeader } from "@/components/page-header"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api/server"
import {
  activityRegistry,
  parseActivityMetadata,
  renderActivity,
} from "@/modules/activity/schemas/activity"
import { requireOrgPermission } from "@/server/permissions/require"

function humanize(value: string) {
  const label = value.replaceAll("_", " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export default async function Page({
  params,
}: PageProps<"/orgs/[slug]/activity/[id]">) {
  await requireOrgPermission("activity:read")

  const { id } = await params

  const activity = await api.activity.get({ id })

  const metadata = parseActivityMetadata(activity.type, activity.metadata)
  const ActivityIcon = activityRegistry[activity.type].icon
  const timestamp = new Date(activity.timestamp)

  const details: { label: string; value: React.ReactNode }[] = [
    {
      label: "Done by",
      value:
        activity.actorType === "user" && activity.actorSnapshot
          ? `${activity.actorSnapshot.name} (${activity.actorSnapshot.email})`
          : humanize(activity.actorType),
    },
    { label: "When", value: formatDate(timestamp, "PPpp") },
    { label: "Type", value: <code>{activity.type}</code> },
    {
      label: "Applies to",
      value: activity.referenceType ? humanize(activity.referenceType) : "—",
    },
  ]

  return (
    <PageBody>
      <PageHeader
        description={formatDistanceToNowStrict(timestamp, { addSuffix: true })}
        eyebrow="Activity"
        media={
          <span className="bg-primary/10 text-primary hidden size-12 shrink-0 items-center justify-center rounded-xl sm:flex">
            <ActivityIcon className="size-6" />
          </span>
        }
        title={renderActivity(activity)}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              {details.map((detail) => (
                <div
                  className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0"
                  key={detail.label}
                >
                  <dt className="text-muted-foreground text-xs">
                    {detail.label}
                  </dt>
                  <dd className="text-sm wrap-break-word">{detail.value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Recorded data</CardTitle>
            <CardDescription>
              Everything stored with this entry.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="bg-muted/50 overflow-x-auto rounded-lg border p-4 text-xs leading-relaxed">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>
    </PageBody>
  )
}
