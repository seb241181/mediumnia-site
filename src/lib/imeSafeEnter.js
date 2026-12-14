export function isSubmissionEnter(event) {
  return event.key === 'Enter' && !event.isComposing && event.keyCode !== 229
}
