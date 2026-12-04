// Utilitários de data trabalhando com string YYYY-MM-DD (sem fuso horário),
// evitando armadilhas de timezone do objeto Date.

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

export function toISODate(year: number, month1: number, day: number): string {
  // month1 = mês 1..12
  return `${year}-${pad2(month1)}-${pad2(day)}`
}

export function parseISODate(iso: string): { year: number; month1: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month1: m, day: d }
}

// Quantos dias tem o mês (month1 = 1..12).
export function daysInMonth(year: number, month1: number): number {
  return new Date(year, month1, 0).getDate()
}

// Retorna a data (YYYY-MM-DD) para o "dia de vencimento" desejado em um
// determinado ano/mês. Se o dia não existir no mês (ex.: 31 em fevereiro),
// usa o último dia do mês. (Regra confirmada no plano.)
export function dateForDayOfMonth(year: number, month1: number, desiredDay: number): string {
  const last = daysInMonth(year, month1)
  const day = Math.min(desiredDay, last)
  return toISODate(year, month1, day)
}

// Avança N meses a partir de um ano/mês base (month1 = 1..12).
export function addMonths(year: number, month1: number, add: number): { year: number; month1: number } {
  const zeroBased = month1 - 1 + add
  const newYear = year + Math.floor(zeroBased / 12)
  const newMonth0 = ((zeroBased % 12) + 12) % 12
  return { year: newYear, month1: newMonth0 + 1 }
}

// Avança N dias a partir de uma data YYYY-MM-DD (usando UTC para evitar bugs de horário de verão).
export function addDays(iso: string, days: number): string {
  const { year, month1, day } = parseISODate(iso)
  const d = new Date(Date.UTC(year, month1 - 1, day + days))
  return toISODate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

// Data de hoje como YYYY-MM-DD no horário local.
export function todayISO(): string {
  const now = new Date()
  return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

// Formata YYYY-MM-DD como dd/mm/aaaa para exibição.
export function formatBR(iso: string): string {
  const { year, month1, day } = parseISODate(iso)
  return `${pad2(day)}/${pad2(month1)}/${year}`
}

// Diferença em dias inteiros entre duas datas YYYY-MM-DD (fim - inicio).
export function diffDaysISO(inicioISO: string, fimISO: string): number {
  const a = parseISODate(inicioISO)
  const b = parseISODate(fimISO)
  const utcA = Date.UTC(a.year, a.month1 - 1, a.day)
  const utcB = Date.UTC(b.year, b.month1 - 1, b.day)
  return Math.floor((utcB - utcA) / (1000 * 60 * 60 * 24))
}

// Converte uma string YYYY-MM-DD ou ISO timestamp completo para YYYY-MM-DD no fuso local,
// mantendo consistência com todayISO().
export function isoTimestampToDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  if (!Number.isNaN(d.getTime())) {
    return toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate())
  }
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : iso
}
