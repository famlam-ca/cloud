"use client"

import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconDots,
  IconEye,
  IconKey,
  IconTrash,
} from "@tabler/icons-react"
import { cn } from "cn"
import { format, formatDistanceToNowStrict } from "date-fns"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"
import type { SSHKeyListItem } from "@/modules/ssh-keys/schemas/ssh-key"

import { KeyInstancesInline } from "./key-instances"
import { PublicKeyDialog } from "./public-key-dialog"

function FingerprintButton({ fingerprint }: { fingerprint: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  return (
    <button
      aria-label={
        isCopied ? "Fingerprint copied" : `Copy fingerprint ${fingerprint}`
      }
      className="-mx-1 flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 self-start rounded-md px-1 py-0.5 font-mono text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
      onClick={() => void copyToClipboard(fingerprint)}
      title={isCopied ? "Copied" : "Copy fingerprint"}
      type="button"
    >
      <span className="truncate">{fingerprint}</span>
      {isCopied ? (
        <IconCheck aria-hidden className="size-3 shrink-0 text-foreground" />
      ) : (
        <IconCopy aria-hidden className="size-3 shrink-0 opacity-60" />
      )}
    </button>
  )
}

function DeleteSshKeyDialog({
  error,
  onConfirm,
  onOpenChange,
  open,
  pending,
  sshKey,
}: {
  error: string | null
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
  open: boolean
  pending: boolean
  sshKey: SSHKeyListItem
}) {
  const [first, ...rest] = sshKey.instances

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconTrash />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle className="break-all">
            Delete &quot;{sshKey.name}&quot;?
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {first ? (
              <>
                It is on <strong>{first.hostname}</strong>
                {rest.length > 0
                  ? ` and ${rest.length} more instance${rest.length === 1 ? "" : "s"}`
                  : null}
                . {rest.length > 0 ? "They keep" : "It keeps"} the key in
                authorized keys until you remove it there. New instances can no
                longer use it.
              </>
            ) : (
              "New instances can no longer use this key."
            )}{" "}
            This cannot be undone.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {error ? (
          <Alert variant="destructive">
            <IconAlertCircle />
            <AlertTitle>Could not delete the key</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={pending}>
            Cancel
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={pending}
            onClick={onConfirm}
            variant="destructive"
          >
            {pending && <Spinner />}
            {pending ? "Deleting…" : "Delete"}
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

export function SshKeyRow({
  canDelete,
  sshKey,
}: {
  canDelete: boolean
  sshKey: SSHKeyListItem
}) {
  const utils = api.useUtils()
  const { copyToClipboard, isCopied } = useCopyToClipboard()
  const [dialog, setDialog] = React.useState<"delete" | "view" | null>(null)

  const deleteKey = api.sshKey.delete.useMutation({
    onSuccess: () => {
      setDialog(null)
      void utils.sshKey.list.invalidate()
      void utils.activity.list.invalidate()
    },
  })

  // Deleted but the list has not refetched yet: keep the row dimmed.
  const removing = deleteKey.isPending || deleteKey.isSuccess
  const createdAt = new Date(sshKey.createdAt)

  return (
    <Item
      aria-busy={removing || undefined}
      className={cn(
        "flex-nowrap items-start rounded-none px-4 transition-[opacity,background-color] hover:bg-muted/30 sm:items-center",
        removing && "pointer-events-none opacity-50",
      )}
      render={<li />}
      size="sm"
    >
      <ItemMedia
        className="size-9 rounded-lg bg-primary/10 text-primary"
        variant="icon"
      >
        <IconKey />
      </ItemMedia>

      <ItemContent className="min-w-0 gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <ItemTitle className="min-w-0">
            <span className="block truncate">{sshKey.name}</span>
          </ItemTitle>
          <Badge variant="secondary">{sshKey.type}</Badge>
        </div>
        <FingerprintButton fingerprint={sshKey.fingerprint} />
        <p className="truncate text-xs text-muted-foreground">
          {sshKey.comment ? `${sshKey.comment} · ` : null}
          Added{" "}
          <time
            dateTime={createdAt.toISOString()}
            suppressHydrationWarning
            title={format(createdAt, "PPpp")}
          >
            {formatDistanceToNowStrict(createdAt, { addSuffix: true })}
          </time>
        </p>
        <KeyInstancesInline
          className="mt-1 lg:hidden"
          instances={sshKey.instances}
          onShowAll={() => setDialog("view")}
        />
      </ItemContent>

      <KeyInstancesInline
        className="hidden w-64 shrink-0 lg:flex"
        instances={sshKey.instances}
        onShowAll={() => setDialog("view")}
      />

      <ItemActions className="shrink-0 gap-1">
        <Button
          aria-label={isCopied ? "Public key copied" : "Copy public key"}
          className="max-sm:w-9 max-sm:px-0"
          onClick={() => void copyToClipboard(sshKey.publicKey)}
          size="sm"
          title="Copy public key"
          type="button"
          variant="outline"
        >
          {isCopied ? <IconCheck /> : <IconCopy />}
          <span className="max-sm:hidden">
            {isCopied ? "Copied" : "Copy key"}
          </span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={`More actions for ${sshKey.name}`}
                className="-mr-2"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <IconDots className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setDialog("view")}>
              <IconEye />
              View details
            </DropdownMenuItem>
            {canDelete ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    deleteKey.reset()
                    setDialog("delete")
                  }}
                  variant="destructive"
                >
                  <IconTrash />
                  Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>

      <PublicKeyDialog
        onOpenChange={(open) => setDialog(open ? "view" : null)}
        open={dialog === "view"}
        sshKey={sshKey}
      />
      {canDelete ? (
        <DeleteSshKeyDialog
          error={deleteKey.error?.message ?? null}
          onConfirm={() => deleteKey.mutate({ id: sshKey.id })}
          onOpenChange={(open) => setDialog(open ? "delete" : null)}
          open={dialog === "delete"}
          pending={deleteKey.isPending}
          sshKey={sshKey}
        />
      ) : null}
    </Item>
  )
}
