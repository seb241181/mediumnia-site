export function isSubmissionEnter(event) {
  const keyboard = event.nativeEvent ?? event
  // Safari can finish composition just before keydown and still report 229.
  return event.key === 'Enter' && !keyboard.isComposing && keyboard.keyCode !== 229
}
