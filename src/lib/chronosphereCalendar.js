// Fichier d'agenda (.ics) des fenêtres d'une lecture : créé dans le navigateur,
// lisible par iPhone, Google Agenda et Outlook. Ni question, ni thème, ni donnée
// de naissance : un agenda est souvent partagé.
const PAGE_URL = 'https://mediumia.fr/chronosphere'

function compact(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? day.replaceAll('-', '') : null
}

function dayAfter(day) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function buildChronosphereCalendar(timing, now = new Date()) {
  const windows = [
    ['prioritaire', 'ChronoSphère · fenêtre prioritaire', 'La période la plus porteuse de votre lecture ChronoSphère.', timing?.primary],
    ...(timing?.alternatives || []).slice(0, 2).map((window, index) => [
      `secondaire-${index + 1}`, 'ChronoSphère · fenêtre secondaire', 'Une période d’appui de votre lecture ChronoSphère.', window,
    ]),
    ['prudence', 'ChronoSphère · zone de prudence', 'Une période qui invite à plus de discernement.', timing?.caution],
  ].filter(([, , , window]) => compact(window?.start) && compact(window?.end))
  if (!windows.length) return null

  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const events = windows.flatMap(([id, title, text, window]) => [
    'BEGIN:VEVENT',
    `UID:${compact(window.start)}-${id}-${stamp}@mediumia.fr`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(window.start)}`,
    `DTEND;VALUE=DATE:${compact(dayAfter(window.end))}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${text} Un climat symbolique\\, pas une certitude.`,
    `URL:${PAGE_URL}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title}`,
    'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
  ])
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MediumIA//ChronoSphere//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR', '']
    .flatMap(foldLine)
    .join('\r\n')
}

// Lignes de 75 octets au plus, comme l'exige le format.
function foldLine(line) {
  const encoder = new TextEncoder()
  const parts = []
  let current = ''
  for (const char of line) {
    if (encoder.encode(current + char).length > 74) {
      parts.push(current)
      current = ` ${char}`
    } else current += char
  }
  return [...parts, current]
}

export function downloadChronosphereCalendar(timing) {
  const content = buildChronosphereCalendar(timing)
  if (!content) return false
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'mes-fenetres-chronosphere.ics'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  return true
}
