import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWebhookFields } from '../lib/webhook.js'

test('webhook carries UTMs, Google click ids and the paid-landing entry point', () => {
  const f = buildWebhookFields({
    utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'hendra-aircon', utm_content: 'ad1', utm_term: 'car aircon',
    gclid: 'GCLID123', gbraid: 'GB456',
    booking_entry_point: 'paid_landing', landing_page_type: '/aircon-service-hendra-g/',
  })
  assert.equal(f.utm_source, 'google')
  assert.equal(f.utm_medium, 'cpc')
  assert.equal(f.utm_campaign, 'hendra-aircon')
  assert.equal(f.utm_content, 'ad1')
  assert.equal(f.utm_term, 'car aircon')
  assert.equal(f.gclid, 'GCLID123')
  assert.equal(f.gbraid, 'GB456')
  assert.equal(f.wbraid, '')
  assert.equal(f['Booking Entry Point'], 'paid_landing')
  assert.equal(f['Landing Page'], '/aircon-service-hendra-g/')
  assert.equal(f.booking_entry_point, 'paid_landing')
  assert.equal(f.landing_page_type, '/aircon-service-hendra-g/')
})
