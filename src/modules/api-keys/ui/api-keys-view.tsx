"use client"

import {
  IconAlertTriangle,
  IconApiApp,
  IconCheck,
  IconCopy,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import * as React from "react"

import { PageBody, PageHeader } from "@/components/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { APP_NAME } from "@/constants/app"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"

const EXPIRY_OPTIONS = [
  { label: "Never", value: "never" },
  { label: "30 days", value: "30" },
  { label: "90 days", value: "90" },
  { label: "1 year", value: "365" },
] as const

function formatDate(value: Date | null) {
  return value ? new Date(value).toLocaleDateString() : "never"
}

function CreateKeyDialog({
  onCreated,
  onOpenChange,
  open,
}: {
  onCreated: (key: string) => void
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const formId = React.useId()
  const [name, setName] = React.useState("")
  const [expiry, setExpiry] = React.useState<string>("never")

  const create = api.apiKey.create.useMutation({
    onSuccess(data) {
      setName("")
      setExpiry("never")
      onCreated(data.key)
    },
  })

  function handleOpenChange(next: boolean) {
    if (!next && create.isPending) return
    if (!next) create.reset()
    onOpenChange(next)
  }

  return (
    <ResponsiveDialog onOpenChange={handleOpenChange} open={open}>
      <ResponsiveDialogContent>
        <ResponsiveDialogForm
          onSubmit={(e) => {
            e.preventDefault()
            create.mutate({
              expiresInDays: expiry === "never" ? null : Number(expiry),
              name: name.trim(),
            })
          }}
        >
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Create API key</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              The key acts as you, with your permissions in this organization.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="space-y-4">
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
              <Input
                autoComplete="off"
                id={`${formId}-name`}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Terraform"
                value={name}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-expiry`}>Expires</FieldLabel>
              <Select
                onValueChange={(value) => value && setExpiry(value)}
                value={expiry}
              >
                <SelectTrigger id={`${formId}-expiry`}>
                  <SelectValue>
                    {EXPIRY_OPTIONS.find((o) => o.value === expiry)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {create.error ? (
              <Alert variant="destructive">
                <IconAlertTriangle />
                <AlertTitle>Couldn&apos;t create the key</AlertTitle>
                <AlertDescription>{create.error.message}</AlertDescription>
              </Alert>
            ) : null}
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <Button
              disabled={create.isPending}
              onClick={() => handleOpenChange(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button disabled={!name.trim() || create.isPending} type="submit">
              {create.isPending && <Spinner />}
              {create.isPending ? "Creating…" : "Create key"}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function RevealKeyDialog({
  onClose,
  secret,
}: {
  onClose: () => void
  secret: string | null
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  return (
    <ResponsiveDialog
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={secret !== null}
    >
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Copy your API key</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            This is the only time the full key is shown. Store it somewhere
            safe.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3">
            <code className="flex-1 text-sm break-all">{secret}</code>
            <Button
              aria-label="Copy key"
              onClick={() => secret && void copyToClipboard(secret)}
              size="icon"
              type="button"
              variant="outline"
            >
              {isCopied ? <IconCheck /> : <IconCopy />}
            </Button>
          </div>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button onClick={onClose} type="button">
            Done
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

export function ApiKeysView() {
  const utils = api.useUtils()
  const [keys] = api.apiKey.list.useSuspenseQuery()
  const [ownAccess] = api.access.forOrg.useSuspenseQuery()
  const canCreate = ownAccess.permissions.includes("apiKey:create")
  const canRevokeAny = ownAccess.permissions.includes("apiKey:revoke")

  const [creating, setCreating] = React.useState(false)
  const [revealed, setRevealed] = React.useState<string | null>(null)
  const [toRevoke, setToRevoke] = React.useState<(typeof keys)[number] | null>(
    null,
  )

  const revoke = api.apiKey.revoke.useMutation({
    async onSuccess() {
      void utils.organization.resourceSummary.invalidate()
      await utils.apiKey.list.invalidate()
      setToRevoke(null)
    },
  })

  return (
    <PageBody>
      <PageHeader
        actions={
          canCreate ? (
            <Button onClick={() => setCreating(true)}>
              <IconPlus /> Create key
            </Button>
          ) : null
        }
        description="Keys act as the person who created them, with that person's permissions. They stop working when that person leaves."
        title="API keys"
      />
      <Card size="sm">
        <CardContent>
          {keys.length === 0 ? (
            <Empty className="border border-dashed bg-muted/40 py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconApiApp />
                </EmptyMedia>
                <EmptyTitle>No API keys yet</EmptyTitle>
                <EmptyDescription>
                  {canCreate
                    ? `Create a key to use the ${APP_NAME} API from scripts and tools.`
                    : "You can see the keys you create here."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="divide-y">
              {keys.map((key) => {
                const expired = key.expired
                const dead = !key.enabled || expired || !key.creatorActive

                return (
                  <div
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
                    key={key.id}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <IconApiApp className="size-4" />
                    </span>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">
                          {key.name ?? "Unnamed key"}
                        </span>
                        {key.start ? (
                          <code className="text-xs text-muted-foreground">
                            {key.start}...
                          </code>
                        ) : null}
                        {key.own ? (
                          <Badge variant="secondary">Yours</Badge>
                        ) : null}
                        {!key.creatorActive ? (
                          <Badge variant="destructive">Creator left</Badge>
                        ) : expired ? (
                          <Badge variant="destructive">Expired</Badge>
                        ) : !key.enabled ? (
                          <Badge variant="outline">Disabled</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {key.creator ? `Created by ${key.creator.name} · ` : ""}
                        {new Date(key.createdAt).toLocaleDateString()} · Expires{" "}
                        {formatDate(key.expiresAt)} · Last used{" "}
                        {key.lastRequest
                          ? new Date(key.lastRequest).toLocaleDateString()
                          : "never"}
                      </p>
                    </div>
                    {key.own || canRevokeAny ? (
                      <Button
                        aria-label={`Revoke ${key.name ?? "key"}`}
                        onClick={() => setToRevoke(key)}
                        size="sm"
                        variant="outline"
                      >
                        <IconTrash />
                        {dead ? "Remove" : "Revoke"}
                      </Button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>

        <CreateKeyDialog
          onCreated={(key) => {
            setCreating(false)
            setRevealed(key)
            void utils.apiKey.list.invalidate()
            void utils.organization.resourceSummary.invalidate()
          }}
          onOpenChange={setCreating}
          open={creating}
        />

        <RevealKeyDialog onClose={() => setRevealed(null)} secret={revealed} />

        <ResponsiveDialog
          onOpenChange={(open) => {
            if (open || revoke.isPending) return
            setToRevoke(null)
            revoke.reset()
          }}
          open={toRevoke !== null}
          variant="alert"
        >
          <ResponsiveDialogContent>
            <ResponsiveDialogHeader>
              <ResponsiveDialogMedia variant="destructive">
                <IconTrash />
              </ResponsiveDialogMedia>
              <ResponsiveDialogTitle>
                Revoke &quot;{toRevoke?.name ?? "this key"}&quot;?
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                Anything using this key stops working immediately. This cannot
                be undone.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            {revoke.error ? (
              <ResponsiveDialogBody>
                <Alert variant="destructive">
                  <IconAlertTriangle />
                  <AlertTitle>Couldn&apos;t revoke the key</AlertTitle>
                  <AlertDescription>{revoke.error.message}</AlertDescription>
                </Alert>
              </ResponsiveDialogBody>
            ) : null}
            <ResponsiveDialogFooter>
              <ResponsiveDialogCancel disabled={revoke.isPending}>
                Cancel
              </ResponsiveDialogCancel>
              <ResponsiveDialogAction
                disabled={revoke.isPending}
                onClick={() => toRevoke && revoke.mutate({ id: toRevoke.id })}
                variant="destructive"
              >
                {revoke.isPending && <Spinner />}
                {revoke.isPending ? "Revoking…" : "Revoke"}
              </ResponsiveDialogAction>
            </ResponsiveDialogFooter>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      </Card>
    </PageBody>
  )
}
