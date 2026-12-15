import type { Metadata } from "next"

import { AdminCategoryList } from "@/modules/admin/ui/catalog/category-list"

export const metadata: Metadata = {
  title: "Categories",
}

export default function Page() {
  return <AdminCategoryList />
}
