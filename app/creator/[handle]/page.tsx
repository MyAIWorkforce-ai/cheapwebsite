import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  allCreatorHandles,
  getCreatorByHandle,
  getProductsByCreatorHandle,
  toCardProduct,
  type Product,
} from '@/lib/catalog'
import { dbCreatorByHandle } from '@/lib/listings'
import ProductCard from '@/components/ProductCard'
import StructuredData from '@/components/StructuredData'
import CopyShareButton from '@/components/CopyShareButton'
import { pageMetadata } from '@/lib/seo'
import { breadcrumbLd } from '@/lib/jsonld'

// Demo-catalogue creators are pre-rendered; real DB creators are
// resolved on demand (dynamicParams stays true by default).
export function generateStaticParams() {
  return allCreatorHandles().map((handle) => ({ handle }))
}

// ISR: revalidate the creator page every 60 seconds so newly-published
// listings appear within a minute for any visitor, without paying the
// TTFB cost of dynamic rendering on every hit. The publish + edit
// actions also call revalidatePath('/creator/<handle>') for an instant
// invalidation on the specific handle that just changed.
export const revalidate = 60

type ResolvedCreator = {
  name: string
  handle: string // with leading @
  bio: string
  joined: string
  items: Product[]
}

// Try the demo catalogue first, then fall back to a real DB creator.
async function resolveCreator(
  handleParam: string,
): Promise<ResolvedCreator | null> {
  const seedCreator = getCreatorByHandle(handleParam)
  const seedItems = getProductsByCreatorHandle(handleParam)
  if (seedCreator && seedItems.length > 0) {
    return {
      name: seedCreator.name,
      handle: seedCreator.handle,
      bio: seedCreator.bio,
      joined: seedCreator.joined,
      items: seedItems,
    }
  }
  const db = await dbCreatorByHandle(handleParam)
  if (db) {
    return {
      name: db.creator.name,
      handle: db.creator.handle,
      bio: db.creator.bio,
      joined: db.creator.joined,
      items: db.products,
    }
  }
  return null
}

export async function generateMetadata({
  params,
}: {
  params: { handle: string }
}) {
  const creator = await resolveCreator(params.handle)
  if (!creator) return { title: 'Creator not found — Skillzy' }
  const handle = creator.handle.replace(/^@/, '')
  return pageMetadata({
    title: `${creator.name} — Creator on Skillzy`,
    description: (creator.bio || `${creator.name} sells on Skillzy.`).slice(0, 160),
    path: `/creator/${handle}`,
    keywords: [creator.name, creator.handle, 'Skillzy creator', 'AI agent creator'],
    ogType: 'profile',
  })
}

export default async function CreatorPage({
  params,
}: {
  params: { handle: string }
}) {
  const creator = await resolveCreator(params.handle)
  if (!creator) notFound()

  const items = creator.items
  const totalReviews = items.reduce((acc, p) => acc + p.ratingCount, 0)
  const avgRating =
    totalReviews > 0
      ? items.reduce((acc, p) => acc + p.rating * p.ratingCount, 0) /
        totalReviews
      : 0

  const handle = creator.handle.replace(/^@/, '')
  return (
    <div className="paper">
      <StructuredData
        data={breadcrumbLd([
          { name: 'Home', path: '/' },
          { name: 'Creators', path: '/marketplace' },
          { name: creator.name, path: `/creator/${handle}` },
        ])}
      />
      {/* breadcrumb */}
      <div className="max-w-page mx-auto px-6 lg:px-10 pt-8 sm:pt-10">
        <nav
          aria-label="Breadcrumb"
          className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-muted"
        >
          <Link href="/marketplace" className="hover:text-brand-gold transition-colors">
            Marketplace
          </Link>
          <span className="mx-2">/</span>
          <span className="text-brand-ink">{creator.name}</span>
        </nav>
      </div>

      {/* HERO */}
      <section className="px-6 lg:px-10 pt-10 sm:pt-14 pb-16 sm:pb-20 border-b border-brand-hairline">
        <div className="max-w-page mx-auto">
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-gold">
            Creator · {creator.handle}
          </span>
          <h1
            className="font-display mt-5 text-5xl sm:text-7xl lg:text-[7rem] tracking-tight leading-[0.95]"
            style={{ letterSpacing: '-0.03em' }}
          >
            {creator.name}
          </h1>
          <p className="mt-7 text-xl text-brand-ink max-w-2xl leading-relaxed">
            {creator.bio}
          </p>

          <div className="mt-7">
            <CopyShareButton
              url={`/creator/${handle}`}
              shareTitle={`${creator.name} on Skillzy`}
              shareText={`${creator.name} — drop-in AI agent skills, setups & guides on Skillzy.`}
              label="Share this creator"
            />
          </div>

          <dl className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-px bg-brand-hairline border border-brand-hairline max-w-3xl">
            <div className="bg-brand-cream-card p-5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-muted">
                Listings
              </dt>
              <dd
                className="font-display text-3xl mt-1.5"
                style={{ letterSpacing: '-0.03em' }}
              >
                {items.length}
              </dd>
            </div>
            <div className="bg-brand-cream-card p-5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-muted">
                Avg rating
              </dt>
              <dd
                className="font-display text-3xl mt-1.5"
                style={{ letterSpacing: '-0.03em' }}
              >
                {totalReviews > 0 ? avgRating.toFixed(1) : '—'}
              </dd>
            </div>
            <div className="bg-brand-cream-card p-5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-muted">
                Joined
              </dt>
              <dd
                className="font-display text-3xl mt-1.5"
                style={{ letterSpacing: '-0.03em' }}
              >
                {creator.joined}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* LISTINGS */}
      <section className="px-6 lg:px-10 py-16 sm:py-24">
        <div className="max-w-page mx-auto">
          <h2
            className="font-display text-4xl sm:text-6xl tracking-tight mb-10"
            style={{ letterSpacing: '-0.03em' }}
          >
            What they{' '}
            <em className="italic text-brand-gold font-medium">sell.</em>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-brand-hairline border border-brand-hairline">
            {items.map((p) => (
              <ProductCard
                key={p.id}
                product={toCardProduct(p)}
                variant={p.featured ? 'emerald' : 'cream'}
              />
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href="/marketplace"
              className="text-sm border-b border-brand-ink pb-0.5 hover:text-brand-gold hover:border-brand-gold transition-colors"
            >
              Back to the catalogue →
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
