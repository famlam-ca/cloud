import { NextResponse } from "next/server"

import { API_PATH } from "@/constants/api"
import { getBaseUrl } from "@/lib/utils"

export async function GET() {
  return NextResponse.redirect(`${getBaseUrl()}${API_PATH}`, 302)
}
