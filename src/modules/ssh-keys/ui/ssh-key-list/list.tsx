"use client"

import { IconKey, IconSparkles2, IconUpload } from "@tabler/icons-react"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import * as React from "react"

import { PageBody, PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { api } from "@/lib/api/client"
import { useSshKeyAccess } from "@/modules/ssh-keys/hooks/use-ssh-key-access"

import { GenerateSSHKeyModal } from "./generate-ssh-key-modal"
import { ImportSSHKeyModal } from "./import-ssh-key-modal"
import { SshKeyRow } from "./row"

type OpenModal = "generate" | "import" | null

export function SshKeysList({ new: newParam }: { new?: string }) {
  const router = useRouter()
  const [sshKeys] = api.sshKey.list.useSuspenseQuery()
  const { canCreate, canDelete } = useSshKeyAccess()

  const requested: OpenModal =
    canCreate && (newParam === "generate" || newParam === "import")
      ? newParam
      : null
  const [openModal, setOpenModal] = React.useState<OpenModal>(requested)

  React.useEffect(() => {
    if (!requested) return
    // oxlint-disable-next-line react/set-state-in-effect
    setOpenModal(requested)
    const url = new URL(window.location.href)
    if (!url.searchParams.has("new")) return
    url.searchParams.delete("new")
    router.replace(`${url.pathname}${url.search}${url.hash}` as Route, {
      scroll: false,
    })
  }, [requested, router])

  return (
    <PageBody>
      <PageHeader
        actions={
          canCreate ? (
            <>
              <ImportSSHKeyModal
                onOpenChange={(open) => setOpenModal(open ? "import" : null)}
                open={openModal === "import"}
                render={<Button variant="outline" />}
              >
                <IconUpload /> Import key
              </ImportSSHKeyModal>
              <GenerateSSHKeyModal
                onOpenChange={(open) => setOpenModal(open ? "generate" : null)}
                open={openModal === "generate"}
                render={<Button />}
              >
                <IconSparkles2 /> Generate key
              </GenerateSSHKeyModal>
            </>
          ) : null
        }
        description="Use SSH keys to securely connect to your instances."
        title="SSH keys"
      />
      <Card className="gap-0 py-0" size="sm">
        {sshKeys.length === 0 ? (
          <CardContent className="py-4">
            <Empty className="border border-dashed bg-muted/40 py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconKey />
                </EmptyMedia>
                <EmptyTitle>
                  {canCreate ? "Add your first SSH key" : "No SSH keys yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {canCreate
                    ? "SSH keys let you connect to your instances without sharing a password. Generate a new key or import one you already use."
                    : "Keys that members of this organization add show up here."}
                </EmptyDescription>
              </EmptyHeader>
              {canCreate ? (
                <EmptyContent className="flex-row flex-wrap justify-center gap-2">
                  <Button onClick={() => setOpenModal("generate")} size="sm">
                    <IconSparkles2 /> Generate key
                  </Button>
                  <Button
                    onClick={() => setOpenModal("import")}
                    size="sm"
                    variant="outline"
                  >
                    <IconUpload /> Import key
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          </CardContent>
        ) : (
          <ul className="divide-y">
            {sshKeys.map((key) => (
              <SshKeyRow canDelete={canDelete} key={key.id} sshKey={key} />
            ))}
          </ul>
        )}
      </Card>
    </PageBody>
  )
}
