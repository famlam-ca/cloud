"use client"

import { IconUserPlus } from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"

const ROLE_OPTIONS = [
  { label: "Member", value: "member" },
  { label: "Admin", value: "admin" },
  { label: "Owner", value: "owner" },
] as const

type Role = (typeof ROLE_OPTIONS)[number]["value"]

/** Renders its own trigger button; renders nothing without `access:invite`. */
export function InviteMemberDialog({
  triggerVariant = "default",
}: {
  triggerVariant?: React.ComponentProps<typeof Button>["variant"]
}) {
  const utils = api.useUtils()
  const formId = React.useId()
  const [ownAccess] = api.access.forOrg.useSuspenseQuery()

  const [open, setOpen] = React.useState(false)
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<Role>("member")

  const invite = api.invitation.invite.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Invitation sent")
      void utils.invitation.list.invalidate()
      setOpen(false)
    },
  })

  if (!ownAccess?.permissions.includes("access:invite")) return null

  function submit(e: React.SyntheticEvent) {
    e.preventDefault()
    if (!email.trim()) return
    invite.mutate({ email: email.trim(), role })
  }

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setEmail("")
          setRole("member")
        }
      }}
      open={open}
    >
      <ResponsiveDialogTrigger
        render={
          <Button variant={triggerVariant}>
            <IconUserPlus />
            Invite member
          </Button>
        }
      />
      <ResponsiveDialogContent>
        <ResponsiveDialogForm onSubmit={submit}>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Invite member</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Invite someone who has already signed in to HHN Cloud. They will
              see the invitation in their account and can accept or decline it.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="space-y-4">
            <Field>
              <FieldLabel htmlFor={`${formId}-email`}>Email</FieldLabel>
              <Input
                autoComplete="off"
                id={`${formId}-email`}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                type="email"
                value={email}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-role`}>Base role</FieldLabel>
              <Select
                onValueChange={(val) => {
                  if (val) setRole(val as Role)
                }}
                value={role}
              >
                <SelectTrigger id={`${formId}-role`}>
                  <SelectValue>
                    {ROLE_OPTIONS.find((o) => o.value === role)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                Only owners can invite admins or owners. Extra access can be
                added after they join.
              </FieldDescription>
            </Field>
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <Button
              disabled={invite.isPending}
              onClick={() => setOpen(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              disabled={
                !email.trim().match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) ||
                invite.isPending
              }
              type="submit"
            >
              {invite.isPending ? <Spinner /> : null}
              Send invitation
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
