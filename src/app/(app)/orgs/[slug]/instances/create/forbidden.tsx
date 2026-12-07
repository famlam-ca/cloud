import { PermissionDenied } from "@/components/permission-denied"

export default function Forbidden() {
  return <PermissionDenied permission={["instance:create", "sshKey:read"]} />
}
