import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

// Slugify matches lib/content.ts::nicheSlug — kept inline here because
// middleware is a separate bundle and must stay dependency-light.
function toSlug(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
}

export async function middleware(request: NextRequest) {
  const url = request.nextUrl

  // "All platforms" is the default catalogue view, not a real platform
  // slug, so /platforms/all has no page. Send it to the full marketplace
  // instead of 404ing.
  if (url.pathname === '/platforms/all') {
    return NextResponse.redirect(new URL('/marketplace', request.url), 301)
  }

  // 301 the legacy query-string filter URLs to the canonical
  // programmatic landing pages (SEO scope 2.5). Slugify both sides so
  // multi-word values like "Grok Bots" / "Real Estate" don't land on a
  // soft-404 like /platforms/grok%20bots.
  if (url.pathname === '/marketplace') {
    const nicheRaw = url.searchParams.get('niche')
    const platformRaw = url.searchParams.get('platform')
    if (nicheRaw) {
      const slug = toSlug(nicheRaw)
      if (slug) {
        return NextResponse.redirect(new URL(`/for/${slug}`, request.url), 301)
      }
    }
    if (platformRaw) {
      const slug = toSlug(platformRaw)
      if (slug) {
        return NextResponse.redirect(
          new URL(`/platforms/${slug}`, request.url),
          301,
        )
      }
    }
  }

  const res = await updateSession(request)

  // Capture creator referral attribution (scope 5.1) — 30-day cookie.
  const ref = url.searchParams.get('ref')
  if (ref) {
    res.cookies.set('skz_ref', ref, {
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
      sameSite: 'lax',
    })
  }

  // Channel tag (?c=qr|social|post|profile|print|link) so creators
  // can see which surface actually converts.
  const ch = url.searchParams.get('c')
  if (ch) {
    res.cookies.set('skz_ch', ch.slice(0, 16), {
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
      sameSite: 'lax',
    })
  }

  // Affiliate attribution (?aff=<handle>) — 30-day cookie. Read at
  // sign-up to tag the new creator as referred by this affiliate.
  const aff = url.searchParams.get('aff')
  if (aff) {
    res.cookies.set('skz_aff', aff.slice(0, 64), {
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
      sameSite: 'lax',
    })
  }

  return res
}

export const config = {
  matcher: [
    // Run on every request except static assets, Next internals, and
    // image-generating routes. Image endpoints (/qr, /marketplace/[id]/
    // share-square) must be excluded because:
    //   - They're fetched by Gmail / Outlook / Apple Mail image proxies
    //     which reject or drop responses that ship with Set-Cookie
    //     headers → email QR shows a broken-image icon.
    //   - They have no user session to update, so updateSession() is
    //     wasted work on a cold start.
    // Matching `.*/qr$` also catches any future /<slug>/qr routes we
    // add without another middleware edit.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|.*/qr$|.*/share-square$).*)',
  ],
}
