"use client"

import { IconLock } from "@tabler/icons-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api/client"

import { DetailList } from "../shared/detail-list"

export function EnvironmentConfig() {
  const [entries] = api.admin.infra.environment.useSuspenseQuery()

  const groups = [...new Set(entries.map((e) => e.group))]

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-start gap-2 text-sm text-muted-foreground md:items-center">
        <IconLock className="mt-0.5 size-4 shrink-0 md:mt-0" />
        Read-only. These come from the deployment&apos;s environment (Dokploy);
        secrets are never shown.
      </p>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {groups.map((group) => (
          <Card key={group}>
            <CardHeader>
              <CardTitle>{group}</CardTitle>
              <CardDescription>Environment variables</CardDescription>
            </CardHeader>
            <CardContent>
              <DetailList
                items={entries
                  .filter((e) => e.group === group)
                  .map((e) => ({
                    label: e.key,
                    value: (
                      <span className="font-mono text-xs">
                        {e.value ?? (
                          <span className="text-muted-foreground">unset</span>
                        )}
                      </span>
                    ),
                  }))}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
