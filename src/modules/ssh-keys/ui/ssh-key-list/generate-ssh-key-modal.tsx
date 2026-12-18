"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import {
  IconAlertCircleFilled,
  IconCheck,
  IconCopy,
  IconDownload,
  IconSparkles2,
} from "@tabler/icons-react"
import { cn } from "cn"
import JSZip from "jszip"
import * as React from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import type * as z from "zod"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"
import type { SSHKey } from "@/modules/ssh-keys/schemas/ssh-key"
import {
  generateSSHKeySchema,
  sshKeyTypes,
} from "@/modules/ssh-keys/schemas/ssh-key"

export function GenerateSSHKeyModal({
  children,
  className,
  onOpenChange,
  open,
  render,
}: {
  children?: React.ReactNode
  className?: string
  onOpenChange?: (open: boolean) => void
  open?: boolean
  render?: React.ReactElement
}) {
  const utils = api.useUtils()
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  const [sshKey, setSSHKey] = React.useState<
    (SSHKey & { privateKey: string }) | null
  >(null)

  const form = useForm<
    z.input<typeof generateSSHKeySchema>,
    unknown,
    z.output<typeof generateSSHKeySchema>
  >({
    defaultValues: {
      comment: "",
      name: "",
      type: "ed25519",
    },
    resolver: zodResolver(generateSSHKeySchema),
  })

  const generateSSHKey = api.sshKey.generate.useMutation({
    onError(error) {
      toast.error("Failed to generate SSH key:", {
        description: error.message,
        position: "top-center",
      })
    },
    onSuccess(data) {
      setSSHKey(data)
      form.reset()
      void utils.sshKey.list.invalidate()
      void utils.activity.list.invalidate()
    },
  })

  const isDisabled = form.formState.isSubmitting || generateSSHKey.isPending

  function onSubmit(data: z.infer<typeof generateSSHKeySchema>) {
    if (isDisabled) return
    generateSSHKey.mutate(data)
  }

  function handleCopyPrivateKey() {
    void copyToClipboard(sshKey?.privateKey || "")
  }

  function handleDownloadKey(
    privateKey: string,
    publicKey: string,
    keyName: string,
  ) {
    const slug = keyName.toLowerCase().replace(/\s/g, "_")
    const zip = new JSZip()
    zip.file(`id_${slug}`, privateKey)
    zip.file(`id_${slug}.pub`, publicKey)
    void zip.generateAsync({ type: "blob" }).then((content: Blob) => {
      const url = URL.createObjectURL(content)
      const a = document.createElement("a")
      a.href = url
      a.download = `id_${slug}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    })
  }

  function handleonOpenChange(next: boolean) {
    onOpenChange?.(next)
    if (!next) {
      setSSHKey(null)
    }
  }

  return (
    <ResponsiveDialog
      onOpenChange={handleonOpenChange}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogTrigger
        className={cn(className)}
        onClick={() => onOpenChange?.(true)}
        render={
          render || (
            <Button
              className="hover:bg-transparent! hover:text-foreground! hover:no-underline"
              disabled={isDisabled}
              size="sm"
              type="button"
              variant="link"
            />
          )
        }
      >
        {children ? (
          children
        ) : (
          <>
            <IconSparkles2 /> Generate key
          </>
        )}
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent size="xl">
        {sshKey ? (
          <>
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                SSH Key Pair generated Successfully
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                Please download your SSH key pair and store it securely.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>

            <ResponsiveDialogBody className="flex flex-col gap-4">
              <Alert variant="warning">
                <IconAlertCircleFilled />
                <AlertTitle className="font-semibold">Important:</AlertTitle>
                <AlertDescription>
                  For security reasons, this is the <strong>only</strong> time
                  you will be able to view or download your private key. Make
                  sure to store it safely.
                </AlertDescription>
              </Alert>

              <div>
                <Label className="mb-2 block font-medium">Private Key:</Label>
                <InputGroup>
                  <InputGroupTextarea
                    className="field-sizing-fixed max-h-48 resize-none font-mono wrap-break-word md:max-h-24"
                    readOnly
                    rows={6}
                    value={sshKey.privateKey}
                  />
                  <InputGroupAddon align="inline-end" className="items-start">
                    <InputGroupButton
                      className="ml-auto text-foreground"
                      onClick={handleCopyPrivateKey}
                      size="icon-xs"
                      type="button"
                    >
                      {isCopied ? (
                        <IconCheck className="text-green-500" />
                      ) : (
                        <IconCopy />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </div>
            </ResponsiveDialogBody>
            <ResponsiveDialogFooter>
              <ResponsiveDialogClose
                disabled={isDisabled}
                onClick={() => handleonOpenChange(false)}
                render={<Button type="button" variant="outline" />}
              >
                Close
              </ResponsiveDialogClose>
              <ResponsiveDialogAction
                disabled={isDisabled}
                onClick={() => {
                  handleDownloadKey(
                    sshKey.privateKey,
                    sshKey.publicKey,
                    sshKey.name,
                  )
                  handleonOpenChange(false)
                }}
                type="button"
              >
                <IconDownload />
                Download Key
              </ResponsiveDialogAction>
            </ResponsiveDialogFooter>
          </>
        ) : (
          <>
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                Generate New SSH Key Pair
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                Generate a new SSH key pair for secure access to your computes.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody>
              <form
                className="space-y-4"
                id="generate-ssh-key-form"
                onSubmit={(e) => {
                  e.stopPropagation()
                  void form.handleSubmit(onSubmit)(e)
                }}
              >
                <Controller
                  control={form.control}
                  name="type"
                  render={({ field, fieldState }) => (
                    <FieldSet className="gap-3">
                      <FieldLegend className="relative" variant="label">
                        Key type
                        <span className="absolute top-0 -right-2 text-xs text-destructive">
                          *
                        </span>
                      </FieldLegend>
                      <FieldDescription>
                        Choose the algorithm used to secure your connection.
                      </FieldDescription>
                      <RadioGroup
                        aria-label="SSH key type"
                        className="grid gap-3 sm:grid-cols-2"
                        name={field.name}
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        {sshKeyTypes.map((type) => (
                          <FieldLabel
                            className="cursor-pointer hover:has-data-checked:bg-primary/10!"
                            htmlFor={`ssh-key-type-${type}`}
                            key={type}
                            onClick={() => field.onChange(type)}
                          >
                            <Field
                              data-invalid={fieldState.invalid}
                              orientation="horizontal"
                            >
                              <FieldContent className="gap-1">
                                <FieldTitle className="tracking-wide uppercase">
                                  {type}
                                </FieldTitle>
                                <FieldDescription>
                                  {type === "ed25519"
                                    ? "Modern, fast, and recommended"
                                    : "Broad compatibility with older systems"}
                                </FieldDescription>
                              </FieldContent>
                              <RadioGroupItem
                                aria-invalid={fieldState.invalid}
                                id={`ssh-key-type-${type}`}
                                value={type}
                              />
                            </Field>
                          </FieldLabel>
                        ))}
                      </RadioGroup>
                      {fieldState.invalid && (
                        <FieldError errors={[fieldState.error]} />
                      )}
                    </FieldSet>
                  )}
                />
                <Controller
                  control={form.control}
                  name="name"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={field.name}>
                        <div className="relative">
                          Name
                          <span className="absolute top-0 -right-2 text-xs text-destructive">
                            *
                          </span>
                        </div>
                      </FieldLabel>
                      <Input
                        {...field}
                        aria-invalid={fieldState.invalid}
                        disabled={isDisabled}
                        id={field.name}
                        placeholder="e.g. work_laptop"
                        type="text"
                      />
                      <FieldDescription>
                        A descriptive name for your SSH key pair. This will help
                        you identify it later.
                      </FieldDescription>
                      {fieldState.invalid && (
                        <FieldError errors={[fieldState.error]} />
                      )}
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="comment"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={field.name}>Comment</FieldLabel>
                      <Textarea
                        {...field}
                        aria-invalid={fieldState.invalid}
                        className="min-h-25 resize-none"
                        disabled={isDisabled}
                        id={field.name}
                        placeholder="Optional comment for your SSH key"
                        value={field.value ?? ""}
                      />
                      <FieldDescription>
                        An optional comment for your SSH key pair. This can be
                        used to provide additional context or information about
                        the key.
                      </FieldDescription>
                      {fieldState.invalid && (
                        <FieldError errors={[fieldState.error]} />
                      )}
                    </Field>
                  )}
                />
              </form>
            </ResponsiveDialogBody>
            <ResponsiveDialogFooter>
              <ResponsiveDialogClose
                disabled={isDisabled}
                onClick={() => onOpenChange?.(false)}
                render={<Button type="button" variant="outline" />}
              >
                Cancel
              </ResponsiveDialogClose>
              <ResponsiveDialogAction
                disabled={isDisabled}
                onClick={form.handleSubmit(onSubmit)}
                type="button"
              >
                {generateSSHKey.isPending ? <Spinner /> : <IconSparkles2 />}
                Generate
              </ResponsiveDialogAction>
            </ResponsiveDialogFooter>
          </>
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
