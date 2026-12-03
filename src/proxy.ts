import { NextResponse, type NextRequest } from "next/server";
import { mutationAllowed } from "@/lib/request-guard";

const SESSION = "hrms_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!mutationAllowed({
    method: request.method,
    pathname,
    site: request.headers.get("sec-fetch-site"),
    origin: request.headers.get("origin"),
    host: request.nextUrl.host,
  })) {
    return NextResponse.json({ error: "This action has to come from the application." }, { status: 403 });
  }
  const protectedPath = pathname.startsWith("/admin") || pathname.startsWith("/employee") || pathname.startsWith("/kiosk");
  const session = request.cookies.get(SESSION)?.value;
  if (protectedPath && !session) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.includes("\\") && !pathname.split("/").includes("..")) {
      url.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/employee/:path*", "/kiosk/:path*", "/api/:path*"],
};
