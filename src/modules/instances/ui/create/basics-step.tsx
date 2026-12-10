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

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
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
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import type { SSHKey } from "@/modules/ssh-keys/schemas/ssh-key"

import type { CreateInstanceValues } from "./steps"

function SshKeyLinks({ quiet, slug }: { quiet?: boolean; slug: string }) {
  const base = organizationPath(slug, "ssh-keys")

  return (
    <>
      <Button
        nativeButton={false}
        render={<Link href={`${base}?new=generate` as Route} />}
        size="sm"
        variant={quiet ? "ghost" : "outline"}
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

export function BasicsStep({
  control,
  slug,
}: {
  control: Control<CreateInstanceValues>
  slug: string
}) {
  const [sshKeys] = api.sshKey.list.useSuspenseQuery()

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
              <FieldDescription>
                3 to 63 letters, numbers, hyphens or dots. Shown across the
                dashboard and set as the machine&apos;s hostname.
              </FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        <Controller
          control={control}
          name="sshKeyId"
          render={({ field, fieldState }) => {
            if (sshKeys.length === 0) {
              return (
                <Field>
                  <FieldLabel>SSH key</FieldLabel>
                  <Empty className="bg-muted/40 border p-8">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <IconKey />
                      </EmptyMedia>
                      <EmptyTitle>No SSH keys yet</EmptyTitle>
                      <EmptyDescription>
                        Instances only accept key-based logins. Add a key to
                        this organization, then come back here.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent className="flex-row flex-wrap justify-center">
                      <SshKeyLinks slug={slug} />
                    </EmptyContent>
                  </Empty>
                </Field>
              )
            }

            const selectedKey =
              sshKeys.find((key) => key.id === field.value) ?? null

            return (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="instance-ssh-key">SSH key</FieldLabel>
                <Combobox
                  items={sshKeys}
                  itemToStringLabel={(key: SSHKey) => key.name}
                  onValueChange={(key: SSHKey | null) =>
                    field.onChange(key?.id ?? "")
                  }
                  value={selectedKey}
                >
                  <ComboboxInput
                    aria-invalid={fieldState.invalid}
                    className="w-full"
                    id="instance-ssh-key"
                    onBlur={field.onBlur}
                    placeholder="Search your keys"
                  >
                    <InputGroupAddon>
                      <IconKey />
                    </InputGroupAddon>
                  </ComboboxInput>
                  <ComboboxContent>
                    <ComboboxEmpty>No matching keys.</ComboboxEmpty>
                    <ComboboxList>
                      <ComboboxCollection>
                        {(key: SSHKey) => (
                          <ComboboxItem key={key.id} value={key}>
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate">{key.name}</span>
                              <span className="text-muted-foreground truncate font-mono text-xs">
                                {key.fingerprint}
                              </span>
                            </span>
                          </ComboboxItem>
                        )}
                      </ComboboxCollection>
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
                <FieldDescription>
                  Installed on the instance so you can connect after launch.{" "}
                  {sshKeys.length} key{sshKeys.length === 1 ? "" : "s"} in this
                  organization.
                </FieldDescription>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
                <div className="-ml-2.5 flex flex-wrap gap-1">
                  <SshKeyLinks quiet slug={slug} />
                </div>
              </Field>
            )
          }}
        />
      </FieldGroup>

      <Alert variant="info">
        <IconLock />
        <AlertTitle>Key-based login only</AlertTitle>
        <AlertDescription>
          Password logins are disabled. Once the instance reports as running,
          give SSH a minute to come up while it finishes booting.
        </AlertDescription>
      </Alert>
    </div>
  )
}
