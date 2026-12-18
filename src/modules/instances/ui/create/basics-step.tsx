"use client"

import {
  IconKey,
  IconLock,
  IconServer2,
  IconSparkles2,
  IconUpload,
} from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"
import { type Control, Controller } from "react-hook-form"

import { QueryBoundary } from "@/components/query-error"
import { SearchableSelect } from "@/components/searchable-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { useSshKeyAccess } from "@/modules/ssh-keys/hooks/use-ssh-key-access"

import type { CreateInstanceValues } from "./steps"

const HOSTNAME_DESCRIPTION =
  "3 to 63 letters, numbers, hyphens or dots. Shown across the dashboard and set as the machine's hostname."

function SshKeyLinks({ quiet, slug }: { quiet?: boolean; slug: string }) {
  const base = organizationPath(slug, "ssh-keys")

  return (
    <>
      <Button
        nativeButton={false}
        render={<Link href={`${base}?new=generate` as Route} />}
        size="sm"
        variant={quiet ? "ghost" : "default"}
      >
        <IconSparkles2 /> Generate a key
      </Button>
      <Button
        nativeButton={false}
        render={<Link href={`${base}?new=import` as Route} />}
        size="sm"
        variant="ghost"
      >
        <IconUpload /> Import a key
      </Button>
    </>
  )
}

function KeyLoginAlert() {
  return (
    <Alert variant="info">
      <IconLock />
      <AlertTitle>Key-based login only</AlertTitle>
      <AlertDescription>
        Password logins are disabled. SSH takes about a minute to come up after
        the instance starts; its page shows when it is ready.
      </AlertDescription>
    </Alert>
  )
}

function SshKeyField({
  control,
  slug,
}: {
  control: Control<CreateInstanceValues>
  slug: string
}) {
  const [sshKeys] = api.sshKey.list.useSuspenseQuery()
  const { canCreate } = useSshKeyAccess()

  return (
    <Controller
      control={control}
      name="sshKeyId"
      render={({ field, fieldState }) => {
        if (sshKeys.length === 0) {
          return (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>SSH key</FieldLabel>
              <Empty className="border bg-muted/40 p-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IconKey />
                  </EmptyMedia>
                  <EmptyTitle>No SSH keys yet</EmptyTitle>
                  <EmptyDescription>
                    {canCreate
                      ? "Instances only accept key-based logins. Add a key to this organization, then come back here to pick it."
                      : "Instances only accept key-based logins. Ask someone who can manage this organization's SSH keys to add one."}
                  </EmptyDescription>
                </EmptyHeader>
                {canCreate && (
                  <EmptyContent className="flex-row flex-wrap justify-center">
                    <SshKeyLinks slug={slug} />
                  </EmptyContent>
                )}
              </Empty>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )
        }

        return (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="instance-ssh-key">SSH key</FieldLabel>
            <SearchableSelect
              aria-invalid={fieldState.invalid}
              className="w-full"
              emptyMessage="No matching keys."
              id="instance-ssh-key"
              items={sshKeys.map((key) => ({
                fingerprint: key.fingerprint,
                keywords: [key.fingerprint],
                label: key.name,
                value: key.id,
              }))}
              onOpenChange={(open) => {
                if (!open) field.onBlur()
              }}
              onValueChange={field.onChange}
              placeholder="Choose a key"
              renderItem={(key) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{key.label}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {key.fingerprint}
                  </span>
                </span>
              )}
              renderValue={(key) => (
                <>
                  <IconKey className="text-muted-foreground" />
                  <span className="truncate">{key.label}</span>
                </>
              )}
              searchPlaceholder="Search your keys…"
              value={field.value || null}
            />
            <FieldDescription>
              Installed on the instance so you can connect after launch.{" "}
              {plural(sshKeys.length, "key")} in this organization.
            </FieldDescription>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            {canCreate && (
              <div className="-ml-2.5 flex flex-wrap gap-1">
                <SshKeyLinks quiet slug={slug} />
              </div>
            )}
          </Field>
        )
      }}
    />
  )
}

/** Shaped like the SSH key field with keys to pick from. */
function SshKeyFieldSkeleton() {
  return (
    <Field aria-busy="true">
      <FieldLabel>SSH key</FieldLabel>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-9 w-64 max-w-full" />
    </Field>
  )
}

export function BasicsStep({
  control,
  slug,
}: {
  control: Control<CreateInstanceValues>
  slug: string
}) {
  return (
    <div className="flex flex-col gap-6">
      <FieldGroup>
        <Controller
          control={control}
          name="hostname"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="instance-hostname">Hostname</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <IconServer2 />
                </InputGroupAddon>
                <InputGroupInput
                  {...field}
                  aria-invalid={fieldState.invalid}
                  autoCapitalize="none"
                  autoComplete="off"
                  className="font-mono"
                  id="instance-hostname"
                  maxLength={63}
                  placeholder="web-server-01"
                  spellCheck={false}
                />
              </InputGroup>
              <FieldDescription>{HOSTNAME_DESCRIPTION}</FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <QueryBoundary
          className="bg-muted/40"
          description="This is a problem on our side, not something you did. You can keep filling in the hostname."
          fallback={<SshKeyFieldSkeleton />}
          title="Couldn't load your SSH keys"
        >
          <SshKeyField control={control} slug={slug} />
        </QueryBoundary>
      </FieldGroup>

      <KeyLoginAlert />
    </div>
  )
}

/**
 * The basics step while the page loads. The hostname field needs no data,
 * but its input stays a placeholder so nothing typed is lost when the real
 * form replaces it.
 */
export function BasicsStepSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <FieldGroup>
        <Field aria-busy="true">
          <FieldLabel>Hostname</FieldLabel>
          <Skeleton className="h-8 w-full" />
          <FieldDescription>{HOSTNAME_DESCRIPTION}</FieldDescription>
        </Field>
        <SshKeyFieldSkeleton />
      </FieldGroup>
      <KeyLoginAlert />
    </div>
  )
}
