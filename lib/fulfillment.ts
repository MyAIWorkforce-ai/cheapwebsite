import type Stripe from 'stripe'
import { env, hasSupabase, hasResend } from '@/lib/env'
import { createServiceClient } from '@/lib/supabase/server'
import { sendPurchaseConfirmation } from '@/lib/email/purchase-confirmation'
import { sendSaleNotification } from '@/lib/email/sale-notification'
import { resolveProduct } from '@/lib/listings'
import { deliveryToken } from '@/lib/delivery-token'
import { listingEmailAttachments } from '@/lib/delivery'

export function orderIdFromIntent(intentId: string) {
  return intentId.replace(/^pi_/, '').slice(0, 12).toUpperCase()
}

/**
 * Record a paid order + send the Skillzy confirmation email.
 *
 * Called from BOTH the Stripe webhook and the post-payment return page,
 * so checkout works even if no webhook endpoint is configured. The
 * Supabase row doubles as the idempotency guard — whichever path runs
 * first inserts it; later runs (webhook retries, page refreshes, the
 * other path) see it and bail before emailing again.
 */
export async function fulfillPaymentIntent(intent: Stripe.PaymentIntent) {
  const listingId =
    (intent.metadata?.listing_id as string | undefined) ?? null
  if (!listingId) return
  if (intent.status !== 'succeeded') return

  // Showcase featured-listing upgrade — different path: no purchase
  // row, no buyer confirmation, no "you just sold" creator email.
  // The webhook's handleCheckoutCompleted does the featured_tier
  // flip; we just bail here so the creator doesn't get a $49 sale
  // notification for what's actually their own platform-fee payment.
  const kind = (intent.metadata?.kind as string | undefined) ?? null
  if (kind === 'feature') return

  const product = await resolveProduct(listingId)
  const buyerEmail = (
    intent.receipt_email ||
    (intent.metadata?.buyer_email as string | undefined) ||
    ''
  )
    .trim()
    .toLowerCase()

  const amount = intent.amount_received ?? intent.amount ?? 0
  const currency = intent.currency ?? 'usd'

  // Three sale routings supported (see /api/checkout/route.ts for the
  // decision tree):
  //
  //   1. Stripe destination charge — creator has Stripe Connect.
  //      transfer_data.destination is set at PaymentIntent creation;
  //      Stripe splits the 80% at charge time. Purchase row is marked
  //      paid_out immediately (money is already on the creator's side).
  //
  //   2. No destination — creator hasn't connected Stripe yet. Per
  //      policy §6 the money stays with Skillzy (no retroactive payout
  //      once they connect later). Purchase row records
  //      creator_payout_cents = 0, status not_owed.
  const destination =
    typeof intent.transfer_data?.destination === 'string'
      ? intent.transfer_data.destination
      : (intent.transfer_data?.destination?.id ?? null)
  const routedToCreator = Boolean(destination)
  // Owe the creator 80% when destination charge routed it; otherwise
  // the full amount stays with Skillzy.
  const oweCreator = routedToCreator
  const fee = oweCreator ? Math.round(amount * 0.2) : amount
  const payout = oweCreator ? amount - Math.round(amount * 0.2) : 0

  // Populate the per-sale payout tracking columns (migration 013).
  const payoutProvider: 'stripe_connect' | null = routedToCreator
    ? 'stripe_connect'
    : null
  const payoutStatus: 'not_owed' | 'paid_out' = routedToCreator
    ? 'paid_out' // destination charge already routed the 80% at charge time
    : 'not_owed' // no Stripe connection → money stays with Skillzy
  const paidOutAt = routedToCreator ? new Date().toISOString() : null

  if (!oweCreator) {
    console.error(
      'Sale recorded but no creator payout method set — full amount stays on the platform.',
      {
        payment_intent: intent.id,
        listing_id: listingId,
        amount_cents: amount,
        reason:
          'Neither transfer_data.destination nor a Wise method was configured at checkout.',
      },
    )
  }

  async function emailBuyer() {
    if (!hasResend || !buyerEmail || !product) return
    try {
      const attachments = await listingEmailAttachments(listingId!)
      await sendPurchaseConfirmation({
        to: buyerEmail,
        product,
        orderId: orderIdFromIntent(intent.id),
        downloadPageUrl: `${env.siteUrl}/order/success?payment_intent=${intent.id}&id=${listingId}&t=${deliveryToken(intent.id)}`,
        attachments,
      })
    } catch (err) {
      console.error('Failed to send purchase email', err)
    }
  }

  // Look up the seller once — both the seller-facing "you sold X"
  // email and the founder "cha-ching" alert want creator details.
  // All failures are non-fatal: emails just send without the extra
  // context if the lookup falls over.
  let sellerEmail: string | null = null
  let sellerHandle: string | null = null
  let listingSlug: string | null = null
  let listingTitle: string | null = null
  if (hasSupabase && product) {
    try {
      const supabase = createServiceClient()
      const { data: listing } = await supabase
        .from('listings')
        .select('creator_id, slug, title')
        .eq('id', listingId)
        .single()
      if (listing?.creator_id) {
        listingSlug = (listing.slug as string) ?? null
        listingTitle = (listing.title as string) ?? null
        const { data: userResp } = await supabase.auth.admin.getUserById(
          listing.creator_id as string,
        )
        sellerEmail = userResp.user?.email ?? null
        const { data: profile } = await supabase
          .from('profiles')
          .select('handle')
          .eq('id', listing.creator_id as string)
          .maybeSingle()
        sellerHandle = (profile?.handle as string | null) ?? null
      }
    } catch (err) {
      console.error('Seller lookup for sale emails failed', err)
    }
  }

  // Seller "you sold X" email. Two variants driven by how the sale
  // was routed:
  //   'stripe' — standard cha-ching, money is on its way through Stripe
  //   'none'   — 🎉 celebratory + connect-Stripe nudge (no scare copy)
  async function emailSeller() {
    if (!hasResend || !product || !sellerEmail) return
    const emailPayoutMethod: 'stripe' | 'none' = routedToCreator
      ? 'stripe'
      : 'none'
    try {
      await sendSaleNotification({
        to: sellerEmail,
        title: listingTitle ?? product.title,
        slug: listingSlug ?? listingId!,
        amountCents: amount,
        payoutCents: payout,
        currency,
        orderId: orderIdFromIntent(intent.id),
        payoutMethod: emailPayoutMethod,
      })
    } catch (err) {
      console.error('Failed to send seller sale notification', err)
    }
  }

  // Founder "new sale" alert to sales@skillzy.ai — fired once per
  // recorded sale (gated by the same fresh-insert guard as the other
  // emails).
  async function emailFounder() {
    if (!hasResend) return
    try {
      const { sendNewSaleNotification } = await import(
        '@/lib/email/admin-notification'
      )
      await sendNewSaleNotification({
        title: product?.title ?? listingId ?? 'Listing',
        amountCents: amount,
        skillzyCents: fee,
        payoutCents: payout,
        currency,
        buyerEmail: buyerEmail || null,
        sellerEmail,
        sellerHandle,
        orderId: orderIdFromIntent(intent.id),
        routedToCreator,
      })
    } catch (err) {
      console.error('Failed to send founder sale notification', err)
    }
  }

  // No DB to dedupe against — best-effort single send.
  if (!hasSupabase) {
    await emailBuyer()
    return
  }

  // The recorded purchase row is the idempotency guard AND the thing
  // the dashboards read. Email ONLY after a row is freshly recorded:
  // if it already exists we've emailed once already; if recording
  // fails we must not email (otherwise every success-page reload
  // re-sends). Downloads still work regardless via the success page.
  try {
    const supabase = createServiceClient()

    const { data: existing } = await supabase
      .from('purchases')
      .select('id')
      .eq('stripe_payment_intent_id', intent.id)
      .maybeSingle()
    if (existing) return

    const { data: inserted, error: insertError } = await supabase
      .from('purchases')
      .insert({
        buyer_id: (intent.metadata?.buyer_id as string | undefined) || null,
        buyer_email: buyerEmail,
        listing_id: listingId,
        amount_cents: amount,
        currency,
        platform_fee_cents: fee,
        creator_payout_cents: payout,
        stripe_payment_intent_id: intent.id,
        referrer_slug:
          (intent.metadata?.referrer_slug as string | undefined) || null,
        referrer_channel:
          (intent.metadata?.referrer_channel as string | undefined) || null,
        status: 'paid',
        // Migration 013 — per-sale payout tracking so the Wise cron can
        // find every sale it still owes a creator + the audit trail is
        // honest about which route the money took.
        payout_provider: payoutProvider,
        payout_status: payoutStatus,
        paid_out_at: paidOutAt,
      })
      .select('id')
      .single()
    if (insertError || !inserted) {
      console.error('Failed to record purchase', insertError)
      return
    }

    // Book an affiliate earning if the selling creator was referred.
    // Best-effort + fully guarded — never blocks the sale.
    try {
      const { data: listing } = await supabase
        .from('listings')
        .select('creator_id')
        .eq('id', listingId)
        .maybeSingle()
      if (listing?.creator_id) {
        const { recordAffiliateEarning } = await import('@/lib/affiliate')
        await recordAffiliateEarning({
          creatorId: listing.creator_id as string,
          purchaseId: inserted.id as string,
          saleAmountCents: amount,
          currency,
        })
      }
    } catch {
      /* affiliate accounting is best-effort */
    }
  } catch (err) {
    console.error('Failed to record purchase', err)
    return
  }

  await emailBuyer()
  await emailSeller()
  await emailFounder()
}
