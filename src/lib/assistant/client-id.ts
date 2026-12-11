// Anonymous usage tracking: a random ID kept in this browser, never linked to
// a person. Shared by the assistant and visit tracking so visits can be
// linked to questions asked.
const CLIENT_ID_KEY = 'flip-assistant-client-id'

export function getClientId(): string | null {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(CLIENT_ID_KEY, id)
    }
    return id
  } catch {
    return null
  }
}
