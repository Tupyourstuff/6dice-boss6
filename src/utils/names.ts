export const compactPlayerName = (name: string): string => {
  const trimmed = name.trim()
  if (/^Player \d+$/i.test(trimmed)) return trimmed
  return trimmed.split(/\s+/)[0] || name
}
