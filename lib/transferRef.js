// Règlement reçu par virement : la référence prend la place du numéro de paiement PayPal.
export const transferRef = (reference) => `VIREMENT-${reference}`
export const isTransferRef = (value) => /^VIREMENT-MIA-[0-9A-F]{8}$/.test(String(value || ''))
