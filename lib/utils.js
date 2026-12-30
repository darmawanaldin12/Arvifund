import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

// ── TIMEZONE HELPER (WIB = UTC+7) ──────────────────────────
export function getLocalDateStr(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export function getLocalDate(date = new Date()) {
  const str = getLocalDateStr(date)
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// ── FORMAT RUPIAH ──────────────────────────────────────────
export function fmt(val) {
  if (val === null || val === undefined || isNaN(val)) return 'Rp 0'
  const n = Number(val)
  if (Math.abs(n) >= 1_000_000_000) return 'Rp ' + (n / 1_000_000_000).toFixed(1).replace('.', ',') + 'M'
  if (Math.abs(n) >= 1_000_000)     return 'Rp ' + (n / 1_000_000).toFixed(1).replace('.', ',') + 'jt'
  if (Math.abs(n) >= 1_000)         return 'Rp ' + (n / 1_000).toFixed(0) + 'rb'
  return 'Rp ' + n.toLocaleString('id-ID')
}

export function fmtFull(val) {
  if (!val && val !== 0) return 'Rp 0'
  return 'Rp ' + Number(val).toLocaleString('id-ID')
}

// ── PARSE TANGGAL ──────────────────────────────────────────
export function parseTanggal(s) {
  if (!s) return null
  // Format: YYYY-MM-DD (dari Supabase)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.split('T')[0].split('-')
    const dt = new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
    return isNaN(dt.getTime()) ? null : dt
  }
  // Format: dd/MM/yyyy (legacy)
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
    const [d, m, y] = s.split('/')
    const dt = new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
    return isNaN(dt.getTime()) ? null : dt
  }
  return null
}

export function fmtTanggal(s) {
  const d = parseTanggal(s)
  if (!d) return s || '-'
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtTanggalShort(s) {
  const d = parseTanggal(s)
  if (!d) return s || '-'
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
}

// ── BASELINE SALDO ─────────────────────────────────────────
// Saldo yang diisi lewat "Ubah saldo" sudah mencakup transaksi yang dicatat sebelumnya.
// Baseline setelah waktu di bawah: transaksi di hari yang sama hanya dihitung kalau
// dicatat SESUDAH saldo diubah. Baseline lama tetap pakai aturan tanggal saja,
// supaya saldo yang sekarang tidak bergeser.
const ATURAN_JAM_MULAI = new Date('2026-12-30T11:01:18Z')

export function isAfterBaseline(row, balanceSetAt) {
  if (!balanceSetAt) return false
  const setAt = new Date(balanceSetAt)
  const setDay = new Date(setAt)
  setDay.setHours(0, 0, 0, 0)
  const day = new Date(row.tanggal + 'T00:00:00')
  if (day.getTime() !== setDay.getTime()) return day > setDay
  if (setAt < ATURAN_JAM_MULAI || !row.created_at) return true
  return new Date(row.created_at) > setAt
}

// ── BULAN ──────────────────────────────────────────────────
export const BULAN_ORDER = [
  'Januari','Februari','Maret','April','Mei','Juni',
  'Juli','Agustus','September','Oktober','November','Desember'
]

export const BULAN_MAP = {
  'Januari':0,'Februari':1,'Maret':2,'April':3,'Mei':4,'Juni':5,
  'Juli':6,'Agustus':7,'September':8,'Oktober':9,'November':10,'Desember':11
}

export function getBulanFromDate(d) {
  return BULAN_ORDER[d.getMonth()]
}

// ── BUILD PERIODS (dengan support override per bulan) ───────
// URUTAN BARU: index 0 = periode TERBARU/berjalan, index 11 = terlama.
// Filter bar akan menampilkan bulan berjalan di posisi paling kiri (pertama),
// geser kanan = bulan-bulan sebelumnya.
export function getEffectivePayDate(bulanNama, tahun, payPeriodDate = 25, overrides = {}) {
  const key = `${bulanNama}-${tahun}`
  return overrides[key] || payPeriodDate
}

export function buildPeriods(payPeriodDate = 25, overrides = {}) {
  const today = new Date()
  const periods = []
  // i = 0  → bulan berjalan (paling baru, index 0 di array)
  // i = 11 → 11 bulan lalu (paling lama, index 11 di array)
  for (let i = 0; i <= 11; i++) {
    const startRef = new Date(today.getFullYear(), today.getMonth() - i, 1)
    const sY = startRef.getFullYear()
    const sM = startRef.getMonth()
    const startBulanNama = BULAN_ORDER[sM]
    const startTgl = getEffectivePayDate(startBulanNama, sY, payPeriodDate, overrides)
    const startDate = new Date(sY, sM, startTgl)
    startDate.setHours(0, 0, 0, 0)
    const endRef = new Date(sY, sM + 1, 1)
    const eY = endRef.getFullYear()
    const eM = endRef.getMonth()
    const endBulanNama = BULAN_ORDER[eM]
    const endTgl = getEffectivePayDate(endBulanNama, eY, payPeriodDate, overrides)
    const endDate = new Date(eY, eM, endTgl - 1)
    endDate.setHours(23, 59, 59, 999)
    const startLabel = BULAN_ORDER[startDate.getMonth()]
    const endLabel   = BULAN_ORDER[endDate.getMonth()]
    const label = startTgl + ' ' + startLabel + ' – ' + (endTgl - 1) + ' ' + endLabel
    periods.push({ start: startDate, end: endDate, label, index: i, startTgl, endTgl })
  }
  return periods
}

// Cari index periode yang sedang berjalan (biasanya 0 karena index 0 = berjalan)
export function getCurrentPeriodIndex(payPeriodDate = 25, overrides = {}) {
  const periods = buildPeriods(payPeriodDate, overrides)
  const now = new Date()
  for (let i = 0; i < periods.length; i++) {
    if (now >= periods[i].start && now <= periods[i].end) return i
  }
  return 0
}

export function filterByPeriod(rows, periodIdx, payPeriodDate = 25, overrides = {}) {
  if (periodIdx === '' || periodIdx === null || periodIdx === undefined) return rows
  const idx = parseInt(periodIdx)
  if (isNaN(idx)) return rows
  const periods = buildPeriods(payPeriodDate, overrides)
  const p = periods[idx]
  if (!p) return rows
  return rows.filter(r => {
    const dt = parseTanggal(r.tanggal)
    if (!dt) return false
    return dt >= p.start && dt <= p.end
  })
}

// ── BUILD SUMMARY ──────────────────────────────────────────
export function buildSummary(expenses, income, cashrecord, planing) {
  let totalExpenses = 0, totalIncome = 0, totalCash = 0
  const byKategori = {}, byBulan = {}, incomeByBulan = {}, byUser = {}, byBank = {}

  expenses.forEach(r => {
    totalExpenses += r.nilai || 0
    if (r.kategori) byKategori[r.kategori] = (byKategori[r.kategori] || 0) + r.nilai
    if (r.bulan)    byBulan[r.bulan]       = (byBulan[r.bulan] || 0) + r.nilai
    if (r.user_id)  byUser[r.user_id]      = (byUser[r.user_id] || 0) + r.nilai
    if (r.bank)     byBank[r.bank]         = (byBank[r.bank] || 0) + r.nilai
  })

  income.forEach(r => {
    totalIncome += r.jumlah || 0
    if (r.bulan) incomeByBulan[r.bulan] = (incomeByBulan[r.bulan] || 0) + (r.jumlah || 0)
  })

  cashrecord.forEach(r => { totalCash += r.nilai || 0 })

  const tarikTunaiByUser = {}, expensesCashByUser = {}, saldoCashByUser = {}
  cashrecord.forEach(r => {
    if (r.user_id) tarikTunaiByUser[r.user_id] = (tarikTunaiByUser[r.user_id] || 0) + r.nilai
  })
  expenses.forEach(r => {
    if (r.user_id && r.transaksi === 'Cash')
      expensesCashByUser[r.user_id] = (expensesCashByUser[r.user_id] || 0) + r.nilai
  })
  Object.keys(tarikTunaiByUser).forEach(uid => {
    saldoCashByUser[uid] = (tarikTunaiByUser[uid] || 0) - (expensesCashByUser[uid] || 0)
  })

  const budgetVsReal = (planing || []).map(p => {
    const realisasi = byKategori[p.kategori] || 0
    return {
      kategori: p.kategori,
      alokasi: p.alokasi || 0,
      realisasi,
      pct: p.alokasi > 0 ? Math.round(realisasi / p.alokasi * 100) : 0
    }
  })

  const recent = [...expenses]
    .sort((a, b) => {
      const da = parseTanggal(a.tanggal), db = parseTanggal(b.tanggal)
      return (db?.getTime() || 0) - (da?.getTime() || 0)
    })
    .slice(0, 10)

  return {
    totalExpenses, totalIncome, totalCash,
    saldo: totalIncome - totalExpenses,
    byKategori, byBulan, incomeByBulan, byUser, byBank,
    budgetVsReal, recent,
    expensesCount: expenses.length,
    cashrecordCount: cashrecord.length,
    tarikTunaiByUser, expensesCashByUser, saldoCashByUser
  }
}

// ── KATEGORI & BANK ────────────────────────────────────────
export const KATEGORI_LIST = [
  'Makanan & Minuman','Transportasi','Kosmetik & Perawatan','Kesehatan',
  'Pakaian & Aksesoris','Elektronik','Rumah Tangga','Pendidikan',
  'Hiburan','Tagihan','Cicilan','Investasi','Bisnis','Biaya Admin','Lainnya','Pemasukan'
]

export const BANK_LIST = ['BCA','Mandiri','BRI','Cash','QRIS','Transfer','Card','Cardless']

export const METODE_LIST = ['Cash','Transfer','QRIS','Card','Cardless']

// Warna badge per metode bayar (dipakai di tab "Semua" transaksi)
export const METODE_COLOR = {
  'Cash': '#16a34a',
  'Transfer': '#3b82f6',
  'QRIS': '#8b5cf6',
  'Card': '#f97316',
  'Cardless': '#06b6d4',
  'Virtual Account Transfer': '#6366f1',
}

export const KATEGORI_ICON = {
  'Makanan & Minuman': '🍽️',
  'Transportasi': '🚗',
  'Kosmetik & Perawatan': '💄',
  'Kesehatan': '💊',
  'Pakaian & Aksesoris': '👕',
  'Elektronik': '📱',
  'Rumah Tangga': '🏠',
  'Pendidikan': '📚',
  'Hiburan': '🎮',
  'Tagihan': '📋',
  'Cicilan': '💳',
  'Investasi': '📈',
  'Bisnis': '💼',
  'Biaya Admin': '🏦',
  'Lainnya': '📦',
  'Pemasukan': '💰',
}

export const KATEGORI_COLOR = {
  'Makanan & Minuman': '#f97316',
  'Transportasi': '#3b82f6',
  'Kosmetik & Perawatan': '#ec4899',
  'Kesehatan': '#22c55e',
  'Pakaian & Aksesoris': '#a855f7',
  'Elektronik': '#06b6d4',
  'Rumah Tangga': '#84cc16',
  'Pendidikan': '#eab308',
  'Hiburan': '#f43f5e',
  'Tagihan': '#6366f1',
  'Cicilan': '#f59e0b',
  'Investasi': '#10b981',
  'Bisnis': '#8b5cf6',
  'Biaya Admin': '#78716c',
  'Lainnya': '#94a3b8',
  'Pemasukan': '#34d399',
}

// ── MoM BADGE ─────────────────────────────────────────────
export function getMoMInfo(valIni, valLalu, mode = 'income') {
  if (!valLalu) return null
  const diff = valIni - valLalu
  const pct = Math.abs(diff / valLalu * 100)
  if (pct < 0.1) return { label: '→ Sama', cls: 'neutral', arrow: '→' }
  const naik = diff >= 0
  let cls, arrow
  if (mode === 'expense') {
    cls = naik ? 'bad' : 'good'
    arrow = naik ? '▲' : '▼'
  } else {
    cls = naik ? 'good' : 'bad'
    arrow = naik ? '▲' : '▼'
  }
  return { label: `${arrow} ${pct.toFixed(1)}%`, cls, arrow, pct }
}
