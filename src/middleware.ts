import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  getCanonicalHostname,
  isInterviewTrixHostname,
  isPrivateAppPath,
  isSearchIndexable,
} from "@/lib/seo/site-url";

const NOINDEX_HEADER = "noindex, nofollow, noarchive, nosnippet";

function withSearchHeaders(
  response: NextResponse,
  pathname: string,
): NextResponse {
  if (!isSearchIndexable() || isPrivateAppPath(pathname)) {
    response.headers.set("X-Robots-Tag", NOINDEX_HEADER);
  }
  return response;
}

const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  // Institute invitation links are opened before sign-in (the page then offers sign-in/sign-up).
  "/invite/(.*)",
  "/sign-up(.*)",
  // Google sign-in from the hackathon Register flow comes back here before there's a session.
  "/sso-callback(.*)",
  "/onboarding(.*)",
  "/api/webhooks(.*)",
  "/api/revalidate",
  "/ai-resume-builder(.*)",
  // The public resume builder: build and preview before signing up.
  "/resume-builder(.*)",
  "/chrome-extension(.*)",
  "/ai-interview-coach(.*)",
  "/ai-coding-practice(.*)",
  "/ai-system-design(.*)",
  "/about-us(.*)",
  "/pricing(.*)",
  "/ats-checker(.*)",
  // Server-side resume thumbnail renderer (guarded by a short-lived signed token, not a session).
  "/render(.*)",
  "/contact(.*)",
  "/refund(.*)",
  "/terms(.*)",
  "/privacy(.*)",
  "/ref(.*)",
  "/hire-ix-talent(.*)",
  "/become-peer-interviewer(.*)",
  "/peer-interviews(.*)",
  "/blogs(.*)",
  "/hiring-games-hackathon-2026(.*)",
  "/product-launch(.*)",
  "/event-registration(.*)",
  "/hackathon-2026(.*)",
  "/hackathon(.*)",
  "/robots.txt",
  "/sitemap.xml",
]);

/** Clerk handshake cookies trigger remote JWKS fetches; stale ones can hang Edge ~50s when offline. */
const DEV_HANDSHAKE_COOKIE_NAMES = [
  "__clerk_handshake",
  "__clerk_handshake_nonce",
] as const;

function devClearStaleHandshakeCookies(request: NextRequest): NextResponse | null {
  if (process.env.NODE_ENV !== "development") return null;
  if (request.nextUrl.searchParams.has("__clerk_handshake")) return null;

  const hasStale = DEV_HANDSHAKE_COOKIE_NAMES.some((name) => request.cookies.has(name));
  if (!hasStale) return null;

  const url = request.nextUrl.clone();
  const res = NextResponse.redirect(url);
  for (const name of DEV_HANDSHAKE_COOKIE_NAMES) {
    res.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return withSearchHeaders(res, url.pathname);
}

const BROKEN_LEADERBOARD_PREFIX =
  "/hackathon/hiring-games-hackathon-2026/leaderboardttps";
const LEADERBOARD_PATH = "/hackathon/hiring-games-hackathon-2026/leaderboard";

/** The launch email glued the leaderboard path to the site URL. Send that address to the real page. */
function brokenLeaderboardRedirect(request: NextRequest): NextResponse | null {
  let pathname = request.nextUrl.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    /* keep the pathname Next already decoded */
  }
  if (!pathname.startsWith(BROKEN_LEADERBOARD_PREFIX)) return null;
  const url = request.nextUrl.clone();
  url.pathname = LEADERBOARD_PATH;
  url.search = "";
  return NextResponse.redirect(url, 308);
}

function canonicalHostRedirect(request: Request): NextResponse | null {
  if (process.env.NODE_ENV !== "production") return null;

  const requestHost = new URL(request.url).hostname.toLowerCase();
  if (!isInterviewTrixHostname(requestHost)) return null;

  const canonicalHost = getCanonicalHostname();
  if (requestHost === canonicalHost) return null;

  const url = new URL(request.url);
  url.hostname = canonicalHost;
  return NextResponse.redirect(url, 308);
}

const clerkHandler = clerkMiddleware(
  async (auth, request) => {
    const hostRedirect = canonicalHostRedirect(request);
    if (hostRedirect) {
      return hostRedirect;
    }

    const pathname = request.nextUrl.pathname;

    if (pathname === "/*") {
      return withSearchHeaders(new NextResponse("Not Found", { status: 404 }), pathname);
    }

    // Clerk appends __clerk_handshake while syncing session cookies across domains /
    // instances. auth.protect() on that request runs before the session exists and can
    // throw in Edge → Vercel MIDDLEWARE_INVOCATION_FAILED. Let the handshake finish first.
    if (request.nextUrl.searchParams.has("__clerk_handshake")) {
      return withSearchHeaders(NextResponse.next(), pathname);
    }

    // Protect private routes — preserve the intended destination for post-login redirect.
    // An App Router soft navigation is an RSC fetch (header `rsc: 1`). Clerk cannot
    // handshake on that fetch. A 307 to the HTML sign-in page makes the router wait
    // forever on the previous page (new users stuck on /onboarding). A 401 tells
    // Next to retry the same URL as a document load, which can complete the handshake.
    if (!isPublicRoute(request)) {
      const { userId } = await auth();
      if (!userId) {
        if (request.headers.get("rsc") === "1") {
          return withSearchHeaders(
            new NextResponse(null, {
              status: 401,
              headers: { "Cache-Control": "no-store" },
            }),
            pathname,
          );
        }
        const signInUrl = new URL("/sign-in", request.url);
        const returnPath = `${pathname}${request.nextUrl.search}`;
        signInUrl.searchParams.set("redirect_url", returnPath);
        return withSearchHeaders(
          NextResponse.redirect(signInUrl),
          pathname,
        );
      }
    }

    return withSearchHeaders(NextResponse.next(), pathname);
  },
  {
    debug: false,
  },
);

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  const leaderboardRedirect = brokenLeaderboardRedirect(request);
  if (leaderboardRedirect) return leaderboardRedirect;

  const handshakeReset = devClearStaleHandshakeCookies(request);
  if (handshakeReset) {
    return handshakeReset;
  }
  return clerkHandler(request, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|mjs|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|mp4|webm|mov|m4v|ogv|mp3|wav|m4a|pdf)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
