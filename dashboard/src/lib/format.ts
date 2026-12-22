import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns"

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—"
  const date = parseISO(value)
  if (!isValid(date)) return value
  return format(date, "yyyy-MM-dd HH:mm:ss")
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "—"
  const date = parseISO(value)
  if (!isValid(date)) return value
  return formatDistanceToNowStrict(date, { addSuffix: true })
}
