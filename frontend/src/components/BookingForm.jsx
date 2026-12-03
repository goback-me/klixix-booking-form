import { useState, useEffect, useRef } from 'preact/hooks'
import Sidebar from './Sidebar'
import StepContent from './StepContent'
import { getPresetWorkshop } from '../constants/workshops'
import { getAddonLookupByWorkshopId, applyAcAddonRule as withAcAddonRule } from '../constants/addons'
import { QUOTE_PAGE_PATHS, presetServiceForUrl, deriveConversionFields } from '../constants/services'
import { noticeForPendingState } from '../constants/notices'
import { brisbaneNow } from '../constants/bookingWindow'
import {
  validateName, validateEmail, validatePhone, validateRegistration, validateMake,
  validateModel, validateYear, validateVin, validateVipNumber, validateAdditionalInfo,
} from '../constants/validation'

export { toAuPhoneDigits, isValidAuPhone } from '../constants/validation'

/**
 * @typedef {{ workshopId: string, name?: string }} Workshop
 * @typedef {{ name: string }} Service
 * @typedef {{
 *   fullName: string,
 *   email: string,
 *   phone: string,
 *   make: string,
 *   model: string,
 *   year: string,
 *   registration: string,
 *   state: string,
 *   additionalInfo: string,
 *   vipNumber: string,
 *   vin: string,
 *   colour: string,
 *   bodyType: string,
 * }} CarDetails
 * @typedef {{
 *   workshop: Workshop | null,
 *   service: Service | null,
 *   date: string,
 *   time: string,
 *   isFlexible: boolean,
 *   unavailableDays: string[],
 *   carDetails: CarDetails,
 *   extras: number[],
 * }} BookingData
 * @typedef {{ message: string, fields?: string[], fieldErrors?: Record<string, string> }} ValidationError
 */

const AU_STATES = /** @type {const} */ (['QLD', 'NSW', 'VIC', 'SA', 'WA', 'TAS', 'NT', 'ACT'])

// QUOTE_PAGE_PATHS now lives in ../constants/services (shared with the service list
// and the testable conversion-field helper).

// The parent site owns the conversion push. The iframe
// only posts a confirmed event to this EXACT origin (never '*'); set per env.
// Production: https://car-one.com.au ; staging: the authorised staging parent origin.
const PARENT_ORIGIN = import.meta.env.VITE_PARENT_ORIGIN || ''

/**
 * @param {string} dateStr
 * @param {string} timeStr
 */
function formatDropOffTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return ''
  const [year, month, day] = dateStr.split('-')
  const timeParts = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i)
  if (!timeParts) return ''
  let hours = parseInt(timeParts[1], 10)
  const minutes = timeParts[2]
  const period = timeParts[3].toUpperCase()
  if (period === 'PM' && hours !== 12) hours += 12
  if (period === 'AM' && hours === 12) hours = 0
  return `${day}/${month}/${year} ${String(hours).padStart(2, '0')}:${minutes}`
}

/**
 * Apply one field change. Changing workshop clears the date and time, because
 * each workshop has its own booking window (e.g. same-day at Woolloongabba only).
 * @param {BookingData} prev
 * @param {keyof BookingData} key
 * @param {any} value
 * @returns {BookingData}
 */
function applySelection(prev, key, value) {
  const next = withAcAddonRule(prev, key, value)
  if (key === 'workshop' && prev.workshop?.workshopId !== value?.workshopId) {
    return { ...next, date: '', time: '' }
  }
  return next
}

/** @type {BookingData} */
const initialBookingData = {
  workshop: null,
  service: null,
  date: '',
  time: '',
  isFlexible: false,
  unavailableDays: [],
  carDetails: {
    fullName: '',
    email: '',
    phone: '',
    make: '',
    model: '',
    year: '',
    registration: '',
    state: 'QLD',
    additionalInfo: '',
    vipNumber: '',
    vin: '',
    colour: '',
    bodyType: '',
  },
  extras: [],
}

/**
 * @param {number} step
 * @param {BookingData} bookingData
 * @param {boolean} [isVip]
 * @returns {ValidationError | null}
 */
function validateStep(step, bookingData, isVip = false) {
  switch (step) {
    case 0:
      if (!bookingData.workshop) return { message: 'Please select a workshop' }
      return null
    case 1:
      if (!bookingData.service) return { message: 'Please select a service' }
      return null
    case 2:
      if (!bookingData.date) return { message: 'Please select a date' }
      if (!bookingData.time) return { message: 'Please select a time slot' }
      return null
    case 3: {
      const d = bookingData.carDetails
      const email = d.email.trim()
      const phone = d.phone.trim()
      const year = String(d.year || '').trim()
      const missing = []
      if (!d.fullName.trim()) missing.push('fullName')
      if (!email) missing.push('email')
      if (!phone) missing.push('phone')
      if (!d.make.trim()) missing.push('make')
      if (!d.model.trim()) missing.push('model')
      if (!year) missing.push('year')
      if (!d.registration.trim()) missing.push('registration')
      if (isVip && !d.vipNumber?.trim()) missing.push('vipNumber')
      if (missing.length) return { message: 'Please fill in all required fields', fields: missing }

      // Each failing field gets its own message so the error points to the right box.
      const fieldErrors = /** @type {Record<string, string>} */ ({})
      const checks = /** @type {[string, string][]} */ ([
        ['registration', validateRegistration(d.registration)],
        ['vin', validateVin(d.vin)],
        ['make', validateMake(d.make)],
        ['model', validateModel(d.model)],
        ['year', validateYear(year)],
        ['fullName', validateName(d.fullName)],
        ['email', validateEmail(email)],
        ['phone', validatePhone(phone)],
        ['vipNumber', isVip ? validateVipNumber(d.vipNumber) : ''],
        ['additionalInfo', validateAdditionalInfo(d.additionalInfo)],
      ])
      for (const [field, msg] of checks) if (msg) fieldErrors[field] = msg

      const invalid = Object.keys(fieldErrors)
      if (invalid.length) {
        return {
          message: invalid.length === 1 ? fieldErrors[invalid[0]] : 'Please fix the highlighted fields.',
          fields: invalid,
          fieldErrors,
        }
      }

      return null
    }
    case 4:
      return null // Add-ons are optional
    default:
      return null
  }
}

/**
 * Workshop preset by the embedding page (e.g. a Hendra page passes ?workshop=hendra).
 * Invalid or missing → null, and the form behaves exactly as before.
 */
function readPresetWorkshop() {
  if (typeof window === 'undefined') return null
  return getPresetWorkshop(new URLSearchParams(window.location.search).get('workshop'))
}

/** The service the embedding paid landing page advertises (from parent_url), or null. */
function readPresetService() {
  if (typeof window === 'undefined') return null
  return presetServiceForUrl(new URLSearchParams(window.location.search).get('parent_url'))
}

export default function BookingForm({ isVip = false }) {
  // With a preset workshop the customer skips the workshop step and starts on
  // Service; they can still go back and switch workshop if they want to.
  const [presetWorkshop] = useState(readPresetWorkshop)
  // A paid landing page preselects the service it advertises (aircon pages →
  // Air Conditioning Service, car-service pages → General Service). Set from the
  // first render and kept on "make another booking"; the customer can still change it.
  const [presetService] = useState(readPresetService)
  // Steps: 0 Workshop, 1 Service, 2 Date & time. A preset workshop skips step 0; a
  // landing-page preset service also skips step 1, so the customer starts on Date &
  // time (Back still takes them to Service if they want to change it).
  const firstStep = presetWorkshop ? (presetService ? 2 : 1) : 0
  const freshBookingData = () => ({
    ...initialBookingData,
    ...(presetWorkshop ? { workshop: presetWorkshop } : {}),
    ...(presetService ? { service: presetService } : {}),
  })
  const [currentStep, setCurrentStep] = useState(firstStep)
  const [bookingData, setBookingData] = useState(freshBookingData)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  // Truthful "received but not confirmed" notice (HTTP 202) — NOT an error, NOT a conversion.
  const [submitNotice, setSubmitNotice] = useState('')
  const [validationError, setValidationError] = useState(/** @type {ValidationError | null} */ (null))
  const [parentUrl, setParentUrl] = useState('')
  // Store UTM/ad params from iframe URL
  const [utmParams, setUtmParams] = useState({})
  // Once a booking succeeds we lock navigation so the progress bar can't be used
  // to go back and Confirm a second time (prevents double bookings).
  const [bookingSubmitted, setBookingSubmitted] = useState(false)
  // Stable id for one booking attempt so a retry / double-click is de-duplicated
  // on the server instead of creating a second booking.
  const idempotencyKeyRef = useRef(/** @type {string | null} */ (null))
  // Synchronous submit lock — React's `submitting` state updates async, so rapid
  // double/triple-clicks can slip through before it flips. A ref blocks them in
  // the same tick, so only one request is ever sent.
  const submitLockRef = useRef(false)
  if (!idempotencyKeyRef.current) {
    idempotencyKeyRef.current =
      (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `bk_${Date.now()}_${Math.random().toString(36).slice(2)}`
  }

  // Broadcast height to parent for inline iframe auto-resize
  useEffect(() => {
    if (window.parent === window) return
    // Step-based minimum heights — summary needs the most room
    const stepMinHeights = [700, 700, 760, 860, 780, 980]
    const minHeight = stepMinHeights[currentStep] ?? 800
    const height = Math.max(minHeight, window.innerHeight)
    window.parent.postMessage({ type: 'carone-resize', height }, PARENT_ORIGIN || '*')
  }, [currentStep])

  // On mount, read UTM/ad params and parent_url from iframe URL
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const pUrl = searchParams.get('parent_url') || '';
      setParentUrl(pUrl);
      const utmKeys = [
        'utm_source','utm_medium','utm_campaign','utm_content','utm_ad','utm_term','matchtype','utm_device','utm_GeoLoc','utm_placement','utm_network','utm_campaign_id','utm_adgroupid','ad_id',
        'gclid','gbraid','wbraid'
      ];
      const paramsObj = /** @type {Record<string, string>} */ ({});
      utmKeys.forEach((key) => {
        paramsObj[key] = searchParams.get(key) || '';
      });
      setUtmParams(paramsObj);
    }
  }, []);

  const isQuotePage = QUOTE_PAGE_PATHS.some((path) => parentUrl.includes(path))

  const apiBaseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
  const [prefetchedUnavailableDays, setPrefetchedUnavailableDays] = useState(/** @type {string[] | null} */ (null))
  // Whether this workshop takes same-day bookings (set server-side per workshop).
  const [prefetchedSameDay, setPrefetchedSameDay] = useState(false)
  const [prefetchDatesLoading, setPrefetchDatesLoading] = useState(false)
  useEffect(() => {
    const workshopId = bookingData.workshop?.workshopId
    if (!workshopId) return
    let isMounted = true
    setPrefetchDatesLoading(true)
    setPrefetchedUnavailableDays(null)
    setPrefetchedSameDay(false)
    const params = new URLSearchParams({ workshop: workshopId, in_days: '180' })
    fetch(`${apiBaseUrl}/api/unavailable-days?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((payload) => {
        if (!isMounted) return
        setPrefetchedUnavailableDays(Array.isArray(payload.unavailable_days) ? payload.unavailable_days : [])
        setPrefetchedSameDay(payload.same_day === true)
      })
      .catch(() => { if (isMounted) setPrefetchedUnavailableDays([]) })
      .finally(() => { if (isMounted) setPrefetchDatesLoading(false) })
    return () => { isMounted = false }
  }, [bookingData.workshop?.workshopId, apiBaseUrl])

  /**
   * @param {keyof BookingData} key
   * @param {BookingData[keyof BookingData]} value
   */
  const updateBookingData = (key, value) => {
    setBookingData((prev) => applySelection(prev, key, value))
    setValidationError(null)
  }

  const steps = ['Workshop', 'Service', 'Date & time', 'Car details', 'Add-ons', 'Summary']
  const progressSteps = steps.slice(0, 5)
  const sidebarCurrentStep = Math.min(currentStep, progressSteps.length - 1)
  const sidebarAllCompleted = currentStep >= progressSteps.length
  const completedStepIndexes = progressSteps
    .map((_, index) => {
      if (index === 4) {
        // Add-ons is optional; mark as completed once user reaches summary.
        return currentStep > 4
      }
      return validateStep(index, bookingData, isVip) === null
    })
    .map((isCompleted, index) => (isCompleted ? index : -1))
    .filter((index) => index >= 0)

  /**
   * The step after `step`. Leaving Workshop skips Service while the landing page's
   * preset service is still the selected one (the customer never has to see it).
   * @param {number} step
   * @param {BookingData} data
   */
  const stepAfter = (step, data) => (
    step === 0 && presetService && data.service?.id === presetService.id ? 2 : step + 1
  )

  const nextStep = () => {
    /** @type {ValidationError | null} */
    const error = validateStep(currentStep, bookingData, isVip)
    if (error) {
      setValidationError(error)
      return
    }
    setValidationError(null)
    setSubmitError('')
    setCurrentStep((prev) => Math.min(stepAfter(prev, bookingData), steps.length - 1))
  }

  /**
   * @param {keyof BookingData} key
   * @param {BookingData[keyof BookingData]} value
   */
  const autoAdvanceWithSelection = (key, value) => {
    const nextData = applySelection(bookingData, key, value)
    setBookingData((prev) => applySelection(prev, key, value))
    setValidationError(null)
    // Delay auto-advance to Step 2 to allow prefetch to complete
    const delay = key === 'service' ? 350 : 0
    setTimeout(() => {
      setCurrentStep((prev) => Math.min(stepAfter(prev, nextData), steps.length - 1))
    }, delay)
  }

  const prevStep = () => {
    setValidationError(null)
    setCurrentStep((prev) => Math.max(prev - 1, 0))
  }

  /** @param {number} targetStep */
  const goToStepFromSidebar = (targetStep) => {
    if (submitting || bookingSubmitted) return

    const isCurrent = targetStep === sidebarCurrentStep
    const isCompleted = completedStepIndexes.includes(targetStep)
    if (isCurrent || isCompleted) {
      setValidationError(null)
      setCurrentStep(targetStep)
    }
  }

  const resetSteps = () => {
    setCurrentStep(firstStep)
    setBookingData(freshBookingData())
    setSubmitError('')
    setSubmitNotice('')
    setValidationError(null)
    setBookingSubmitted(false)
    // A fresh booking gets a fresh idempotency key.
    idempotencyKeyRef.current =
      (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `bk_${Date.now()}_${Math.random().toString(36).slice(2)}`
  }

  /** @param {number[] | undefined} [overrideExtras] */
  const submitBooking = async (overrideExtras) => {
    if (submitLockRef.current || submitting || bookingSubmitted) return
    submitLockRef.current = true
    setSubmitting(true)
    setSubmitError('')
    setSubmitNotice('')

    const { workshop, service, date, time, carDetails, extras } = bookingData
    const effectiveExtras = Array.isArray(overrideExtras) ? overrideExtras : extras
    const addonLookup = getAddonLookupByWorkshopId(workshop?.workshopId)

    /** @type {string[]} */
    const jobTypeNames = []
    /** @type {string[]} */
    const selectedAddonNames = []
    if (service?.name) jobTypeNames.push(service.name)
    effectiveExtras.forEach((id) => {
      const addon = addonLookup[id]
      // "No Add-ons" is a UI convenience, never a real job/add-on.
      if (addon?.name && !addon.noAddon) {
        jobTypeNames.push(addon.name)
        selectedAddonNames.push(addon.name)
      }
    })

    const vehicleSummary = [carDetails.make, carDetails.model, carDetails.year]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' ')
    const userComment = carDetails.additionalInfo?.trim() || 'N/A'
    const addonsSummary = selectedAddonNames.length ? selectedAddonNames.join(', ') : 'None'
    const vipNote = isVip && carDetails.vipNumber?.trim() ? ` | VIP Number: ${carDetails.vipNumber.trim()}` : ''
    const vinNote = carDetails.vin?.trim() ? ` | VIN: ${carDetails.vin.trim()}` : ''
    // Make the flexible choice visible to staff, since the drop-off time is still a firm slot.
    const timingNote = bookingData.isFlexible ? ' | Timing: Flexible (customer happy with any slot)' : ''
    // Flag same-day requests so the team calls the customer to confirm the drop-off.
    const sameDayNote = date === brisbaneNow().ymd ? ' | SAME-DAY BOOKING: please call the customer to confirm drop-off time' : ''
    const enrichedNote = `User Comments: ${userComment} | Service: ${jobTypeNames[0]} | Add-ons: ${addonsSummary}${vinNote}${vipNote}${timingNote}${sameDayNote}`

    // Get parent_url from query string if present
    let parentPageUrl = '';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      parentPageUrl = params.get('parent_url') || '';
    }
    const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
    // Privacy-safe segmentation for analytics (no PII). Entry point lets Ads/GA4
    // separate paid-landing-page bookings from the rest. serviceType is the STABLE
    // service value (e.g. air_conditioning_service), not the display name.
    const { bookingEntryPoint, landingPageType, serviceType } = deriveConversionFields({ parentUrl: parentPageUrl, service })
    // Merge UTM/ad params into payload
    const payload = {
      workshop: workshop?.workshopId || '',
      name: carDetails.fullName,
      phone: carDetails.phone,
      email: carDetails.email,
      state: carDetails.state,
      registration_number: carDetails.registration,
      make: carDetails.make,
      model: carDetails.model,
      year: carDetails.year,
      vin: carDetails.vin?.trim() || '',
      drop_off_time: formatDropOffTime(date, time),
      job_type_names: jobTypeNames,
      note: enrichedNote,
      booking_note: enrichedNote,
      alert: enrichedNote,
      service_addons: selectedAddonNames,
      is_flexible: bookingData.isFlexible || false,
      page_url: pageUrl,
      parent_page_url: parentPageUrl,
      booking_entry_point: bookingEntryPoint,
      landing_page_type: landingPageType,
      idempotency_key: idempotencyKeyRef.current,
      ...(isVip ? { vip_number: carDetails.vipNumber?.trim() || '' } : {}),
      ...utmParams,
    }

    try {
      // The webhook is now sent server-side inside create-booking (with the booking
      // id), so it can't be lost on a quote-page redirect and the endpoint isn't
      // left open to the public.
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/create-booking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      // 202 = received but NOT confirmed (recovery lead) — a valid, non-error response.
      if (!response.ok && response.status !== 202) {
        const data = await response.json().catch(() => ({}))
        // The chosen time is no longer bookable (e.g. a same-day slot went stale
        // while they filled in their details): take them back to pick another.
        if (response.status === 400 && data.field === 'drop_off_time') {
          setCurrentStep(2)
        }
        throw new Error(data.error || 'Booking failed')
      }
      const data = await response.json().catch(() => ({}))

      if (data.confirmed === true) {
        setBookingSubmitted(true)
        // Request accepted (MechanicDesk stored the online request — NOT a staff-created diary booking): fire the booking_request_submitted conversion. The PARENT owns the
        // Ads/GA4 push; the iframe never navigates window.top itself.
        if (window.parent !== window && PARENT_ORIGIN) {
          window.parent.postMessage({
            type: 'carone_booking_request_submitted',
            booking_reference: data.booking_reference,
            workshop: workshop?.workshopId || '',
            service_type: serviceType,
            booking_entry_point: bookingEntryPoint,
            landing_page_type: landingPageType,
          }, PARENT_ORIGIN) // exact origin, never '*'
        }
        // The iframe never redirects to a thank-you page (including on landing
        // pages): it always shows its own confirmation summary.
        setCurrentStep((prev) => Math.min(prev + 1, steps.length - 1))
      } else {
        // HTTP 202 (sync_failed | sync_unknown): received, not confirmed.
        // No conversion, no redirect, no summary — a truthful, state-specific notice only.
        setSubmitNotice(noticeForPendingState(data.state))
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
      // Release the lock so a genuinely failed submit can be retried; a successful
      // one is already blocked by bookingSubmitted.
      submitLockRef.current = false
    }
  }

  return (
    <div className="flex flex-col lg:flex-row bg-white w-full h-full min-h-0 min-w-0 overflow-hidden">
      <Sidebar
        steps={progressSteps}
        currentStep={sidebarCurrentStep}
        allCompleted={sidebarAllCompleted}
        completedStepIndexes={/** @type {any} */ (completedStepIndexes)}
        onStepClick={goToStepFromSidebar}
      />
      <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
        <StepContent
          step={currentStep}
          onNext={nextStep}
          onPrev={prevStep}
          onGoToStep={goToStepFromSidebar}
          onAutoAdvance={/** @type {(key: string, value: unknown) => void} */ (autoAdvanceWithSelection)}
          onReset={resetSteps}
          onSubmit={submitBooking}
          onSkipAndSubmit={() => submitBooking([])}
          submitting={submitting}
          submitError={submitError}
          submitNotice={submitNotice}
          validationError={validationError}
          bookingData={bookingData}
          updateBookingData={/** @type {(key: string, value: unknown) => void} */ (updateBookingData)}
          prefetchedUnavailableDays={prefetchedUnavailableDays}
          prefetchedSameDay={prefetchedSameDay}
          prefetchDatesLoading={prefetchDatesLoading}
          isVip={isVip}
          isQuotePage={isQuotePage}
        />
      </div>
    </div>
  )
}
