import { NextResponse } from "next/server";
import { adminConfigured } from "@/lib/firebase/admin";
import { withApi } from "@/lib/server/http";
import { setupStatus } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    if (!adminConfigured()) {
      return NextResponse.json({ needsSetup: false, adminConfigured: false });
    }
    const status = await setupStatus();
    return NextResponse.json({ ...status, adminConfigured: true });
  });
}
