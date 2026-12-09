"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import {
  Controller,
  type UseFormReturn,
  useForm,
  useWatch,
} from "react-hook-form"
import { toast } from "sonner"
import * as z from "zod"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import {
  organizationLogoSchema,
  organizationNameSchema,
} from "@/modules/organizations/schemas/organization"

const formSchema = z.object({
  logo: organizationLogoSchema,
  name: organizationNameSchema,
})

export type OrgGeneralValues = z.infer<typeof formSchema>

export function useOrgGeneralForm() {
  const [org] = api.organization.get.useSuspenseQuery()
  return useForm<OrgGeneralValues>({
    defaultValues: { logo: org.logo ?? "", name: org.name },
    resolver: zodResolver(formSchema),
  })
}

export function OrgGeneralForm({
  form,
}: {
  form: UseFormReturn<OrgGeneralValues>
}) {
  const router = useRouter()
  const utils = api.useUtils()
  const [org] = api.organization.get.useSuspenseQuery()

  const update = api.organization.update.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess(updated) {
      toast.success("Organization saved")
      form.reset({ logo: updated.logo ?? "", name: updated.name })
      await Promise.all([
        utils.organization.get.invalidate(),
        utils.organization.list.invalidate(),
        utils.account.me.invalidate(),
      ])
      // The sidebar and header get the org from the server layout.
      router.refresh()
    },
  })

  const [logo, name] = useWatch({
    control: form.control,
    name: ["logo", "name"],
  })
  const disabled = update.isPending

  return (
    <Card size="sm">
      <form
        className="contents"
        onSubmit={form.handleSubmit((values) =>
          update.mutate({ id: org.id, ...values }),
        )}
      >
        <CardHeader>
          <CardTitle>General</CardTitle>
          <CardDescription>
            How this organization appears to its members.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="org-name">Name</FieldLabel>
                  <Input
                    {...field}
                    aria-invalid={fieldState.invalid}
                    disabled={disabled}
                    id="org-name"
                    maxLength={60}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
            <Field>
              <FieldLabel htmlFor="org-slug">URL</FieldLabel>
              <Input
                className="font-mono"
                disabled
                id="org-slug"
                readOnly
                value={`/orgs/${org.slug}`}
              />
              <FieldDescription>
                The slug is fixed so links and API calls keep working.
              </FieldDescription>
            </Field>
            <Controller
              control={form.control}
              name="logo"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="org-logo">Logo URL</FieldLabel>
                  <div className="flex items-center gap-3">
                    <Avatar className="after:border-foreground/5">
                      <AvatarImage
                        alt=""
                        src={fieldState.invalid ? undefined : logo || undefined}
                      />
                      <AvatarFallback className="bg-primary/10 text-primary font-heading font-semibold uppercase">
                        {(name || org.name).charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <Input
                      {...field}
                      aria-invalid={fieldState.invalid}
                      disabled={disabled}
                      id="org-logo"
                      placeholder="https://example.com/logo.png"
                      type="url"
                    />
                  </div>
                  <FieldDescription>
                    An https image, shown square. Leave empty to use the
                    initial.
                  </FieldDescription>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 py-3">
          <Button
            disabled={!form.formState.isDirty || update.isPending}
            onClick={() => form.reset()}
            type="button"
            variant="ghost"
          >
            Discard
          </Button>
          <Button
            disabled={!form.formState.isDirty || update.isPending}
            type="submit"
          >
            {update.isPending && <Spinner />}
            Save changes
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
