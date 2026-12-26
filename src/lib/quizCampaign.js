// Attribution explicite, limitée au quiz et à la session de navigation.
export const QUIZ_CAMPAIGNS = ['instagram', 'facebook', 'tiktok', 'google']
const KEY = 'mediumia_quiz_campaign'
export const QUIZ_EVENTS = ['quiz_view', 'quiz_started', 'quiz_completed', 'quiz_shared', 'quiz_email_optin_view', 'quiz_email_optin_completed']
export function readQuizCampaign(url, storage) {
  try {
    const source = new URL(url).searchParams.get('src')
    if (source !== null) {
      if (QUIZ_CAMPAIGNS.includes(source)) { storage.setItem(KEY, source); return source }
      storage.removeItem(KEY)
      return null
    }
    const saved = storage.getItem(KEY)
    return QUIZ_CAMPAIGNS.includes(saved) ? saved : null
  } catch { return null }
}
export function quizMetricSource(event, source, campaign) {
  return source === 'quiz' && QUIZ_EVENTS.includes(event) && QUIZ_CAMPAIGNS.includes(campaign)
    ? 'quiz:' + campaign : source
}

export function readCurrentQuizCampaign() {
  try { return typeof window === 'undefined' ? null : readQuizCampaign(window.location.href, window.sessionStorage) } catch { return null }
}
