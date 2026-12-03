/**
 * Top-level bookable services. Each has a STABLE `value` (used for analytics /
 * booking_request_submitted service_type) that never changes even if the display `name`
 * is reworded. The display `name` is what flows to MechanicDesk via job_type_names.
 */

/** Paid landing-page paths. A parent_url containing one → booking_entry_point=paid_landing. */
export const QUOTE_PAGE_PATHS = [
  '/pre-purchase-new/',
  '/roadworthy-certificate-brisbane/',
  '/european-car-service-brisbane/',
  '/logbook-service-brisbane/',
  '/ac-service-new-brisbane/',
  '/car-mechanic-service-brisbane/',
  '/car-service-hendra-g/',
  '/car-service-woolloongabba-g/',
  '/aircon-service-hendra-g/',
  '/aircon-service-woolloongabba-g/',
  '/roadworthy-certificate-hendra-g/',
  '/roadworthy-certificate-woolloongabba-g/',
]

/** Paid air-conditioning landing pages: each preselects the Air Conditioning Service. */
export const AC_LANDING_PATHS = [
  '/ac-service-new-brisbane/',
  '/aircon-service-hendra-g/',
  '/aircon-service-woolloongabba-g/',
]

/** @param {string} parentUrl */
export function isAcLandingUrl(parentUrl) {
  const url = String(parentUrl || '')
  return AC_LANDING_PATHS.some((p) => url.includes(p))
}

/** Paid general-service landing pages: each preselects General Service. */
export const GENERAL_SERVICE_LANDING_PATHS = [
  '/car-service-hendra-g/',
  '/car-service-woolloongabba-g/',
]

/** Paid roadworthy landing pages: each preselects Roadworthy certificate. */
export const ROADWORTHY_LANDING_PATHS = [
  '/roadworthy-certificate-hendra-g/',
  '/roadworthy-certificate-woolloongabba-g/',
]

/**
 * The service a paid landing page advertises, so the form opens with it selected
 * (the customer can still pick another). Null for any other page.
 * @param {string | null | undefined} parentUrl
 * @returns {Service | null}
 */
export function presetServiceForUrl(parentUrl) {
  const url = String(parentUrl || '')
  if (!url) return null
  if (isAcLandingUrl(url)) return getServiceByValue('air_conditioning_service') || null
  if (GENERAL_SERVICE_LANDING_PATHS.some((p) => url.includes(p))) return getServiceByValue('general_service') || null
  if (ROADWORTHY_LANDING_PATHS.some((p) => url.includes(p))) return getServiceByValue('roadworthy_certificate') || null
  return null
}

/**
 * Indicative price shown with a service. The engine's oil capacity isn't known when
 * booking, so both tiers are shown and the price is confirmed before servicing —
 * never presented as a confirmed total.
 * @typedef {{ headline:string, tiers:{ label:string, price:string }[], note:string }} PriceGuide
 */

/** @typedef {{ id:number, value:string, name:string, image:string, badge?:string, priceGuide?:PriceGuide }} Service */

/** @type {Service[]} */
export const SERVICES = [
  {
    id: 1,
    value: 'general_service',
    name: 'General Service',
    badge: 'Most booked',
    image: './svc-general.png',
    priceGuide: {
      headline: 'From $249 incl. GST',
      tiers: [
        { label: 'Up to 5 litres of engine oil', price: '$249' },
        { label: 'More than 5 litres', price: '$299' },
      ],
      note: "We'll confirm your price before servicing.",
    },
  },
  { id: 2, value: 'vehicle_repair', name: 'Vehicle repair', image: './svc-vehicle-repair.png' },
  { id: 3, value: 'roadworthy_certificate', name: 'Roadworthy certificate', image: './svc-roadworthy.png' },
  { id: 4, value: 'pre_purchase_inspection', name: 'Pre purchase inspection', image: './svc-prepurchase.png' },
  {
    id: 6,
    value: 'air_conditioning_service',
    name: 'Air Conditioning Service',
    image: './svc-air-conditioning.png',
    // Price (special landing offer) and the inspection-first condition live on the
    // landing page, not on the embedded form — so the widget never exposes a price.
  },
  { id: 5, value: 'other_enquiry', name: 'Other enquiry', image: './svc-other.png' },
]

/** @param {string} value */
export function getServiceByValue(value) {
  return SERVICES.find((s) => s.value === value)
}

/**
 * Derive the privacy-safe conversion fields (no PII). Pure — unit-testable.
 * @param {{ parentUrl?: string, service?: { value?: string, name?: string } }} input
 */
export function deriveConversionFields({ parentUrl = '', service } = {}) {
  const url = String(parentUrl || '')
  const matched = QUOTE_PAGE_PATHS.find((p) => url.includes(p))
  const isQuote = Boolean(matched)
  return {
    isQuote,
    bookingEntryPoint: isQuote ? 'paid_landing' : (url ? 'main_site' : 'direct'),
    landingPageType: isQuote ? matched : 'none',
    // STABLE value for analytics; falls back to display name only if value is absent.
    serviceType: (service && (service.value || service.name)) || '',
  }
}
