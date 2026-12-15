"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { IconAlertTriangle } from "@tabler/icons-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"
import * as z from "zod"

import { PageBody, PageHeader } from "@/components/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import {
  SECURITY_GROUP_DESCRIPTION_MAX,
  SECURITY_GROUP_NAME_MAX,
  securityGroupDescriptionSchema,
  securityGroupNameSchema,
} from "@/modules/security-groups/schemas/security-group"

const formSchema = z.object({
  description: securityGroupDescriptionSchema,
  name: securityGroupNameSchema,
})

type FormValues = z.infer<typeof formSchema>

export function CreateSecurityGroupForm({ slug }: { slug: string }) {
  const router = useRouter()
  const utils = api.useUtils()

  const form = useForm<FormValues>({
    defaultValues: { description: "", name: "" },
    resolver: zodResolver(formSchema),
  })

  const create = api.securityGroup.create.useMutation({
    onError(error) {
      if (error.data?.code === "CONFLICT") {
        form.setError("name", { message: error.message })
      }
    },
    onSuccess(group) {
      void utils.securityGroup.list.invalidate()
      void utils.organization.resourceSummary.invalidate()
      router.push(organizationPath(slug, `security-groups/${group.id}`))
    },
  })

  const pending = create.isPending || create.isSuccess
  const formError =
    create.error && create.error.data?.code !== "CONFLICT"
      ? create.error.message
      : null

  return (
    <PageBody className="max-w-2xl">
      <PageHeader
        description="Name the group, then add its rules on the next page."
        title="New security group"
      />
      <Card size="sm">
        <form
          className="contents"
          onSubmit={form.handleSubmit((values) =>
            create.mutate({
              description: values.description || null,
              name: values.name,
            }),
          )}
        >
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>
              Only people in this organization see the name and description.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="security-group-name">
                      Name
                      <span className="-mt-1 -ml-1.5 text-destructive">*</span>
                    </FieldLabel>
                    <Input
                      {...field}
                      aria-invalid={fieldState.invalid}
                      disabled={pending}
                      id="security-group-name"
                      maxLength={SECURITY_GROUP_NAME_MAX}
                      placeholder="web-servers"
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="description"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="security-group-description">
                      Description
                    </FieldLabel>
                    <Textarea
                      {...field}
                      aria-invalid={fieldState.invalid}
                      className="resize-none"
                      disabled={pending}
                      id="security-group-description"
                      maxLength={SECURITY_GROUP_DESCRIPTION_MAX}
                      placeholder="HTTP and HTTPS from anywhere"
                      rows={3}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </FieldGroup>
            {formError && (
              <Alert className="mt-6" variant="destructive">
                <IconAlertTriangle />
                <AlertTitle>The security group was not created</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button
              disabled={pending}
              nativeButton={false}
              render={<Link href={organizationPath(slug, "security-groups")} />}
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={pending} type="submit">
              {pending && <Spinner />}
              {pending ? "Creating…" : "Create security group"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </PageBody>
  )
}
