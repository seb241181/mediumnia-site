// Rebuild the event from a small allowlist. Error messages may contain customer
// text, so even exception values and function names must never leave the browser.
export function sanitizeTechnicalEvent(event) {
  if (event.type) return null // no transactions, logs, sessions or replay events
  const values = (event.exception?.values || []).slice(0, 3).map(exception => {
    const frames = (exception.stacktrace?.frames || []).flatMap(frame => {
      try {
        const url = new URL(frame.filename)
        if (!['mediumia.fr', 'www.mediumia.fr'].includes(url.hostname) ||
            !/^\/assets\/[a-zA-Z0-9_.-]+\.js$/.test(url.pathname)) return []
        return [{ filename: url.origin + url.pathname, in_app: true,
          ...(Number.isSafeInteger(frame.lineno) ? { lineno: frame.lineno } : {}),
          ...(Number.isSafeInteger(frame.colno) ? { colno: frame.colno } : {}) }]
      } catch { return [] }
    })
    return { type: ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError'].includes(exception.type) ? exception.type : 'Error',
      value: 'Erreur technique MediumIA', stacktrace: { frames } }
  })
  if (!values.some(value => value.stacktrace.frames.length)) return null
  return {
    ...(typeof event.event_id === 'string' && /^[a-f0-9]{32}$/.test(event.event_id) ? { event_id: event.event_id } : {}),
    platform: 'javascript', level: 'error', environment: 'production',
    // Keep this protocol control even when replacing the rest of the SDK data:
    // omitting it lets the ingestion server infer an IP and enrich geography.
    sdk: { name: 'sentry.javascript.react', version: '11.29.0', settings: { infer_ip: 'never' } },
    // Explicit, non-identifying unspecified IP prevents automatic geolocation.
    // The project's server-side IP scrubber removes this constant on ingestion.
    user: { ip_address: '0.0.0.0' },
    exception: { values }, tags: { application: 'mediumia-site' },
  }
}
