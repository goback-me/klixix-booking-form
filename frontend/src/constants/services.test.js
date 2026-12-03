import test from 'node:test'
import assert from 'node:assert/strict'
import { SERVICES, QUOTE_PAGE_PATHS, AC_LANDING_PATHS, isAcLandingUrl, presetServiceForUrl, getServiceByValue, deriveConversionFields } from './services.js'
import { HENDRA_ADDONS, GABBA_ADDONS } from './addons.js'

const AC = getServiceByValue('air_conditioning_service')

test('AC is a top-level service (shared list → available at both workshops)', () => {
  assert.ok(AC, 'AC service exists')
  assert.equal(AC.name, 'Air Conditioning Service')
  assert.equal(AC.value, 'air_conditioning_service')
})

test('only General Service carries a price guide; AC price stays on the landing page', () => {
  for (const s of SERVICES) {
    assert.equal('priceLabel' in s, false, `${s.value} must not carry a single price label`)
    if (s.value !== 'general_service') assert.equal('priceGuide' in s, false, `${s.value} must not carry a price`)
  }
})

test('General Service shows both oil tiers and is never a confirmed total', () => {
  const g = getServiceByValue('general_service').priceGuide
  assert.equal(g.headline, 'From $249 incl. GST')
  assert.deepEqual(g.tiers, [
    { label: 'Up to 5 litres of engine oil', price: '$249' },
    { label: 'More than 5 litres', price: '$299' },
  ])
  assert.match(g.note, /confirm your price before servicing/)
})

test('every AC landing path is a recognised paid path', () => {
  for (const p of AC_LANDING_PATHS) assert.ok(QUOTE_PAGE_PATHS.includes(p), p)
})

test('new Google Ads landing pages → paid_landing with the right page', () => {
  for (const p of ['/car-service-hendra-g/', '/car-service-woolloongabba-g/', '/aircon-service-hendra-g/', '/aircon-service-woolloongabba-g/', '/roadworthy-certificate-hendra-g/', '/roadworthy-certificate-woolloongabba-g/']) {
    const r = deriveConversionFields({ parentUrl: `https://car-one.com.au${p}?utm_source=google&gclid=abc`, service: AC })
    assert.equal(r.bookingEntryPoint, 'paid_landing', p)
    assert.equal(r.landingPageType, p)
  }
})

test('aircon pages preselect AC; car-service pages do not', () => {
  assert.equal(isAcLandingUrl('https://car-one.com.au/aircon-service-hendra-g/'), true)
  assert.equal(isAcLandingUrl('https://car-one.com.au/aircon-service-woolloongabba-g/?utm_source=google'), true)
  assert.equal(isAcLandingUrl('https://car-one.com.au/ac-service-new-brisbane/'), true)
  assert.equal(isAcLandingUrl('https://car-one.com.au/car-service-hendra-g/'), false)
  assert.equal(isAcLandingUrl(''), false)
})

test('removed spring-service pages (404) are no longer paid paths', () => {
  assert.equal(QUOTE_PAGE_PATHS.some((p) => p.includes('spring-service')), false)
})

test('AC paid-LP classification → paid_landing + /ac-service-new-brisbane/ + air_conditioning_service', () => {
  const r = deriveConversionFields({ parentUrl: 'https://carone-booking-parent-staging.vercel.app/ac-service-new-brisbane/', service: AC })
  assert.equal(r.bookingEntryPoint, 'paid_landing')
  assert.equal(r.landingPageType, '/ac-service-new-brisbane/')
  assert.equal(r.serviceType, 'air_conditioning_service')
})

test('non-paid main_site → main_site/none; stable value emitted (not display name)', () => {
  const r = deriveConversionFields({ parentUrl: 'https://car-one.com.au/book/', service: getServiceByValue('general_service') })
  assert.equal(r.bookingEntryPoint, 'main_site')
  assert.equal(r.landingPageType, 'none')
  assert.equal(r.serviceType, 'general_service')
})

test('no parent url → direct', () => {
  assert.equal(deriveConversionFields({ parentUrl: '', service: AC }).bookingEntryPoint, 'direct')
})

test('derived conversion fields contain NO PII keys', () => {
  const r = deriveConversionFields({ parentUrl: AC_LANDING_PATHS[0], service: AC })
  for (const k of ['name', 'email', 'phone', 'registration', 'registration_number', 'vin', 'address']) {
    assert.equal(k in r, false)
  }
})

test('obsolete "A/C re-gas & full service" / "AC Regas" add-on removed from BOTH workshops', () => {
  for (const [label, list] of [['Hendra', HENDRA_ADDONS], ['Woolloongabba', GABBA_ADDONS]]) {
    const hit = list.find((a) => /re-gas\s*&\s*full service/i.test(a.name) || /^ac regas$/i.test(a.name))
    assert.equal(hit, undefined, `${label} still offers a removed re-gas add-on`)
  }
})

test('distinct AC cleaning products are retained (not the removed re-gas service)', () => {
  assert.ok(HENDRA_ADDONS.some((a) => /clean & deodoriser/i.test(a.name)))
  assert.ok(GABBA_ADDONS.some((a) => /cabin filter/i.test(a.name)))
})

test('each paid landing page preselects the service it advertises', () => {
  const cases = {
    'https://car-one.com.au/aircon-service-hendra-g/?utm_source=google&gclid=x': 'air_conditioning_service',
    'https://car-one.com.au/aircon-service-woolloongabba-g/': 'air_conditioning_service',
    'https://car-one.com.au/ac-service-new-brisbane/': 'air_conditioning_service',
    'https://car-one.com.au/car-service-hendra-g/?utm_source=google': 'general_service',
    'https://car-one.com.au/car-service-woolloongabba-g/': 'general_service',
    'https://car-one.com.au/roadworthy-certificate-hendra-g/?utm_source=google': 'roadworthy_certificate',
    'https://car-one.com.au/roadworthy-certificate-woolloongabba-g/': 'roadworthy_certificate',
  }
  for (const [url, value] of Object.entries(cases)) {
    assert.equal(presetServiceForUrl(url)?.value, value, url)
  }
})

test('other pages preselect nothing', () => {
  for (const url of ['', null, undefined, 'https://car-one.com.au/', 'https://car-one.com.au/roadworthy-certificate-brisbane/']) {
    assert.equal(presetServiceForUrl(url), null, String(url))
  }
})
