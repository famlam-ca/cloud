"use client"

import { IconAlertTriangle, IconUserPlus } from "@tabler/icons-react"
import { keepPreviousData } from "@tanstack/react-query"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompleteStatus,
} from "@/components/ui/autocomplete"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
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
import { initials } from "@/helpers/initials"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

const ROLE_OPTIONS = [
  { label: "Member", value: "member" },
  { label: "Admin", value: "admin" },
  { label: "Owner", value: "owner" },
] as const

type Role = (typeof ROLE_OPTIONS)[number]["value"]

type Suggestion =
  inferRouterOutputs<AppRouter>["invitation"]["searchUsers"][number]

const MIN_SEARCH_LENGTH = 2
const SEARCH_DEBOUNCE_MS = 250
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
    onSuccess() {
      void utils.invitation.list.invalidate()
      setOpen(false)
    },
  })

  if (!ownAccess?.permissions.includes("access:invite")) return null

  const errorCode = invite.error?.data?.code
  const emailError =
    errorCode === "NOT_FOUND" ||
    errorCode === "CONFLICT" ||
    errorCode === "BAD_REQUEST"
      ? invite.error?.message
      : undefined
  const roleError =
    errorCode === "FORBIDDEN" ? invite.error?.message : undefined
  const formError =
    invite.error && !emailError && !roleError ? invite.error.message : null

  function submit(e: React.SyntheticEvent) {
    e.preventDefault()
    const trimmed = email.trim()
    if (!EMAIL_PATTERN.test(trimmed)) return
    invite.mutate({ email: trimmed, role })
  }

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setEmail("")
          setRole("member")
          invite.reset()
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
            <Field data-invalid={emailError ? true : undefined}>
              <FieldLabel htmlFor={`${formId}-email`}>Name or email</FieldLabel>
              <InviteeInput
                enabled={open}
                id={`${formId}-email`}
                invalid={!!emailError}
                onChange={(next) => {
                  setEmail(next)
                  if (invite.error) invite.reset()
                }}
                value={email}
              />
              <FieldError>{emailError}</FieldError>
            </Field>
            <Field data-invalid={roleError ? true : undefined}>
              <FieldLabel htmlFor={`${formId}-role`}>Base role</FieldLabel>
              <Select
                onValueChange={(val) => {
                  if (val) setRole(val as Role)
                  if (invite.error) invite.reset()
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
              <FieldError>{roleError}</FieldError>
            </Field>
            {formError && (
              <Alert variant="destructive">
                <IconAlertTriangle />
                <AlertTitle>The invitation was not sent</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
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
              disabled={!EMAIL_PATTERN.test(email.trim()) || invite.isPending}
              type="submit"
            >
              {invite.isPending ? <Spinner /> : null}
              {invite.isPending ? "Sending…" : "Send invitation"}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

/**
 * Email input that suggests existing users who can still be invited. The
 * value stays free text: picking a suggestion fills in that user's email,
 * and any typed email can be submitted as is.
 */
function InviteeInput({
  enabled,
  id,
  invalid,
  onChange,
  value,
}: {
  enabled: boolean
  id: string
  invalid: boolean
  onChange: (value: string) => void
  value: string
}) {
  const trimmed = value.trim()
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS)
  const searchable = trimmed.length >= MIN_SEARCH_LENGTH

  // One request per pause in typing; earlier searches come from the cache.
  const search = api.invitation.searchUsers.useQuery(
    { query: debounced },
    {
      enabled: enabled && debounced.length >= MIN_SEARCH_LENGTH,
      placeholderData: keepPreviousData,
      retry: false,
      staleTime: 30_000,
    },
  )

  const suggestions: Suggestion[] = searchable ? (search.data ?? []) : []
  const settled = debounced === trimmed && !search.isFetching

  let status: React.ReactNode = null
  if (searchable) {
    if (search.isError) {
      status = "Suggestions are unavailable. You can still type an email."
    } else if (!search.data) {
      status = (
        <>
          <Spinner />
          Searching…
        </>
      )
    } else if (settled && suggestions.length === 0) {
      status =
        "No one to suggest. Members and people with a pending invitation are not listed."
    }
  }

  return (
    <Autocomplete
      filter={null}
      items={suggestions}
      itemToStringValue={(item: Suggestion) => item.email}
      onValueChange={onChange}
      value={value}
    >
      <AutocompleteInput
        aria-invalid={invalid || undefined}
        autoComplete="off"
        id={id}
        inputMode="email"
        placeholder="Search people or enter an email"
        spellCheck={false}
      />
      <AutocompleteContent
        aria-busy={search.isFetching || undefined}
        hidden={!status && suggestions.length === 0}
      >
        <AutocompleteStatus>{status}</AutocompleteStatus>
        <AutocompleteList>
          {(item: Suggestion) => (
            <AutocompleteItem key={item.id} value={item}>
              <Avatar className="size-7">
                <AvatarImage alt={item.name} src={item.image ?? undefined} />
                <AvatarFallback>{initials(item.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="truncate font-medium">{item.name}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {item.email}
                </div>
              </div>
            </AutocompleteItem>
          )}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  )
}
