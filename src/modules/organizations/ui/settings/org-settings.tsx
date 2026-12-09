"use client"

import { PageBody, PageHeader } from "@/components/page-header"

import { OrgDangerZone } from "./danger-zone"
import { OrgDetails } from "./details"
import { OrgGeneralForm, useOrgGeneralForm } from "./general-form"
import { OrgPreview } from "./preview"

export function OrgSettings({ canDelete }: { canDelete: boolean }) {
  const form = useOrgGeneralForm()

  return (
    <PageBody>
      <PageHeader
        description="Name, logo and lifecycle of this organization."
        title="Settings"
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_35rem]">
        <div className="lg:col-start-1 lg:row-start-1">
          <OrgGeneralForm form={form} />
        </div>
        <aside className="flex flex-col gap-6 lg:sticky lg:top-[calc(var(--header-height)+0.5rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <OrgPreview control={form.control} />
          <OrgDetails />
        </aside>
        {canDelete && (
          <div className="lg:col-start-1 lg:row-start-2">
            <OrgDangerZone />
          </div>
        )}
      </div>
    </PageBody>
  )
}
