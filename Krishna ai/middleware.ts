import { NextResponse, type NextRequest } from "next/server";

function getAllowedOrigins(req: NextRequest): Set<string> {
  const allowed = new Set<string>([req.nextUrl.origin]);

  const configured = process.env.ALLOWED_ORIGIN?.split(",") ?? [];
  for (const item of configured) {
    const trimmed = item.trim().replace(/\/+$/, "");
    if (trimmed) allowed.add(trimmed);
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (siteUrl) allowed.add(siteUrl);

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    allowed.add(`https://${vercelUrl}`);
  }

  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }

  return allowed;
}

export function middleware(req: NextRequest): NextResponse {
  const origin = req.headers.get("origin")?.replace(/\/+$/, "");
  const allowedOrigins = getAllowedOrigins(req);

  if (origin && !allowedOrigins.has(origin)) {
    return NextResponse.json({ error: "Origin not allowed." }, { status: 403 });
  }

  if (req.method === "OPTIONS") {
    const res = new NextResponse(null, { status: 204 });
    if (origin && allowedOrigins.has(origin)) {
      res.headers.set("Access-Control-Allow-Origin", origin);
      res.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.headers.set("Access-Control-Allow-Headers", "Content-Type");
      res.headers.set("Vary", "Origin");
    }
    return res;
  }

  const res = NextResponse.next();
  if (origin && allowedOrigins.has(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}

export const config = {
  matcher: ["/api/:path*"],
};
