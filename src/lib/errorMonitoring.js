import * as Sentry from '@sentry/react'
import { sanitizeTechnicalEvent } from './errorMonitoringPrivacy.js'

const enabled = import.meta.env.PROD && import.meta.env.VITE_SENTRY_ENABLED === 'true' && Boolean(import.meta.env.VITE_SENTRY_DSN)
if (enabled) {
  try {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: 'production',
    defaultIntegrations: false,
    integrations: [Sentry.globalHandlersIntegration()],
    sendDefaultPii: false,
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [],
      urlQueryParams: false, graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false }, mcp: { inputs: false, outputs: false },
      databaseQueryData: false, queues: false, stackFrameVariables: false, frameContextLines: 0,
    },
    maxBreadcrumbs: 0,
    enableLogs: false,
    tracesSampleRate: 0,
    tracePropagationTargets: [],
    beforeSend: sanitizeTechnicalEvent,
    beforeBreadcrumb: () => null,
    beforeSendTransaction: () => null,
  })
  } catch {
    // Monitoring must never stop the customer's page from rendering.
    console.warn('[MediumIA] Error monitoring unavailable')
  }
}

export function reportRenderError(error) {
  if (enabled) Sentry.captureException(error)
}
