import {
  MembersTableSkeleton,
  RolesMatrixSkeleton,
} from "@/modules/members/ui/members-skeletons"

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <MembersTableSkeleton rows={4} />
      <RolesMatrixSkeleton />
    </div>
  )
}
