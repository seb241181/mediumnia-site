// Mise en page d'une nouvelle MediumIA. Sans dépendance : la même fonction sert à
// l'envoi (serveur) et à l'aperçu dans l'espace de Sébastien.

export const NEWSLETTER_PAGES = [
  ['/ateliers', 'Les ateliers'],
  ['/rdv/sebastien-seguin', 'Prendre rendez-vous'],
  ['/oracle', 'L’Oracle'],
  ['/conferences', 'Les conférences'],
  ['/formation', 'La formation'],
  ['/chronosphere', 'ChronoSphère'],
  ['/infos', 'Les Infos MediumIA'],
]

// Réglages des ateliers tant que Sébastien n'a rien changé.
export const DEFAULT_WORKSHOP = {
  themes: ['Développer ma médiumnité', 'Écouter mon intuition', 'Pratiquer avec les cartes', 'Je me laisse surprendre'],
  places: null,
  address: '',
}

export function cleanWorkshop(input = {}) {
  const line = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
  const themes = [...new Set((Array.isArray(input.themes) ? input.themes : []).map(line).filter(Boolean))]
  if (!themes.length || themes.length > 8 || themes.some((theme) => theme.length > 60)) return { error: 'themes_invalid' }
  const places = line(input.places) === '' ? null : Number(input.places)
  if (places !== null && (!Number.isInteger(places) || places < 1 || places > 500)) return { error: 'places_invalid' }
  const address = line(input.address)
  if (address && (address.length < 3 || address.length > 200)) return { error: 'address_invalid' }
  return { workshop: { themes, places, address } }
}

export const FIRST_NEWSLETTER = {
  subject: 'Les ateliers reviennent en 2027, ça vous dit ?',
  message: `Bonjour,

J’ai une nouvelle à partager avec vous : en 2027, j’ai envie de reprendre les ateliers en présence.

Avant de fixer une date, je voudrais savoir si l’idée vous plaît et ce que vous aimeriez y vivre.

Si c’est le cas, dites-le-moi avec le bouton ci-dessous. Cela prend une minute, c’est gratuit et cela ne vous engage à rien. Je vous préviendrai si une date est fixée.`,
  buttonLabel: 'Oui, ça m’intéresse',
  buttonPath: '/ateliers',
}

const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Le texte reçu est nettoyé et borné ; le bouton ne mène qu'à une page connue du site.
export function cleanNewsletter(input = {}) {
  const line = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
  const news = {
    subject: line(input.subject),
    message: String(input.message ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    buttonLabel: line(input.buttonLabel),
    buttonPath: String(input.buttonPath ?? ''),
  }
  if (news.subject.length < 3 || news.subject.length > 120) return { error: 'subject_invalid' }
  if (news.message.length < 10 || news.message.length > 4000) return { error: 'message_invalid' }
  if (news.buttonLabel.length < 2 || news.buttonLabel.length > 60) return { error: 'button_invalid' }
  if (!NEWSLETTER_PAGES.some(([path]) => path === news.buttonPath)) return { error: 'button_invalid' }
  return { news }
}

export function buildNewsletterEmail({ subject, message, buttonLabel, buttonPath }, unsubscribeUrl) {
  const url = `https://mediumia.fr${buttonPath}?src=nouvelles`
  const paragraphs = String(message).split(/\n{2,}/)
  const why = 'Vous recevez ce message parce que vous avez accepté les actualités de MediumIA.'
  return {
    subject,
    text: [...paragraphs, `${buttonLabel} : ${url}`, 'À très bientôt,\nSébastien · MediumIA', `${why}\nMe désinscrire : ${unsubscribeUrl}`].join('\n\n'),
    html: `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#f5f0e6;font-family:Georgia,serif"><table width="100%" cellspacing="0" cellpadding="0" border="0" role="presentation"><tr><td align="center" style="padding:32px 16px"><table width="100%" cellspacing="0" cellpadding="0" border="0" role="presentation" style="max-width:560px;background:#fffdf8;border:1px solid #e1d2aa;border-radius:16px"><tr><td style="padding:34px 28px;color:#1A1535;font-size:16px;line-height:1.65">
<p style="margin:0 0 18px;color:#8a6a1c;font-size:12px;letter-spacing:2px">LES NOUVELLES DE MEDIUMIA</p>
${paragraphs.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
<p style="margin:26px 0"><a href="${esc(url)}" style="display:inline-block;padding:14px 26px;background:#d4af5a;color:#1A1535;font-weight:bold;text-decoration:none;border-radius:12px">${esc(buttonLabel)}</a></p>
<p>À très bientôt,<br><strong>Sébastien · MediumIA</strong></p>
<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid #eee2c4;font-size:12px;color:#59516b">${why} <a href="${esc(unsubscribeUrl)}" style="color:#59516b">Me désinscrire</a></p>
</td></tr></table></td></tr></table></body></html>`,
  }
}
