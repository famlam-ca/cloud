"use client"

import { IconCheck, IconCopy } from "@tabler/icons-react"
import { format } from "date-fns"

import { Button } from "@/components/ui/button"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import type { SSHKeyListItem } from "@/modules/ssh-keys/schemas/ssh-key"

import { KeyInstancesList } from "./key-instances"

function CopyableValue({
  label,
  multiline = false,
  value,
}: {
  label: string
  multiline?: boolean
  value: string
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-1 pl-3">
        <code
          className={
            multiline
              ? "max-h-32 flex-1 overflow-y-auto py-1.5 font-mono text-xs break-all select-all"
              : "flex-1 truncate py-1.5 font-mono text-xs select-all"
          }
        >
          {value}
        </code>
        <Button
          aria-label={isCopied ? `${label} copied` : `Copy ${label}`}
          onClick={() => void copyToClipboard(value)}
          size="icon-xs"
          title={isCopied ? "Copied" : `Copy ${label.toLowerCase()}`}
          type="button"
          variant="ghost"
        >
          {isCopied ? <IconCheck /> : <IconCopy />}
        </Button>
      </div>
    </div>
  )
}

export function PublicKeyDialog({
  onOpenChange,
  open,
  sshKey,
}: {
  onOpenChange: (open: boolean) => void
  open: boolean
  sshKey: SSHKeyListItem
}) {
  return (
    <ResponsiveDialog onOpenChange={onOpenChange} open={open}>
      <ResponsiveDialogContent size="lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="break-all">
            {sshKey.name}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {sshKey.type.toUpperCase()} key, added{" "}
            {format(new Date(sshKey.createdAt), "PPP")}. Pick it when you create
            an instance, or add the public key to{" "}
            <code className="text-xs">~/.ssh/authorized_keys</code> on any
            server.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-4">
          <CopyableValue
            label="Public key"
            multiline
            value={sshKey.publicKey}
          />
          <CopyableValue label="Fingerprint" value={sshKey.fingerprint} />
          {sshKey.comment ? (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Comment
              </span>
              <p className="text-sm break-all">{sshKey.comment}</p>
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Instances
              {sshKey.instances.length > 0
                ? ` (${sshKey.instances.length})`
                : null}
            </span>
            <KeyInstancesList instances={sshKey.instances} />
          </div>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel>Close</ResponsiveDialogCancel>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
