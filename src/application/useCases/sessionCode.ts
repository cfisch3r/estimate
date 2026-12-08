import { buildSessionCode, type SessionCode } from '../../domain/sessionCode'

/** A short, shareable session code that doubles as the Trystero room id. */
export function generateSessionCode(): SessionCode {
  const buffer = new Uint8Array(1)
  return buildSessionCode(() => {
    crypto.getRandomValues(buffer)
    return buffer[0]!
  })
}
