import { NextResponse, type NextRequest } from "next/server";

const SESSION = "hrms_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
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
  matcher: ["/admin/:path*", "/employee/:path*", "/kiosk/:path*"],
};
