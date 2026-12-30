import { supabase } from './supabase'
import { BULAN_ORDER } from './utils'

// Supabase TIDAK mengembalikan error kalau UPDATE ditolak RLS — hasilnya cuma 0 baris
// yang berubah. Tanpa pengecekan ini, UI menampilkan "Berhasil disimpan" padahal
// datanya tidak berubah sama sekali.
function assertUpdated(data, label) {
  if (!data || data.length === 0) {
    throw new Error(`${label} tidak berubah — kemungkinan ditolak izin database (RLS) atau data sudah dihapus.`)
  }
  return data
}

// Supabase membatasi satu respons (default 1000 baris). Tanpa paginasi, transaksi lama
// terpotong diam-diam dan saldo jadi salah. Ambil per halaman sampai habis.
// buildQuery harus punya urutan yang unik (akhiri dengan .order('id')) agar halaman
// tidak tumpang tindih.
async function fetchAll(buildQuery) {
  const rows = []
  for (;;) {
    const { data, error } = await buildQuery().range(rows.length, rows.length + 999)
    if (error) throw error
    if (!data || data.length === 0) return rows
    rows.push(...data)
  }
}

// ── PROFILES ───────────────────────────────────────────────
export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single()
  if (error) throw error
  return data
}

export async function getAllProfiles() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, chat_id, pay_period_date, pay_period_overrides')
  if (error) throw error
  return data || []
}

// ── EXPENSES ───────────────────────────────────────────────
export async function getExpenses() {
  return fetchAll(() => supabase
    .from('expenses')
    .select('*')
    .not('toko', 'like', '[AUDIT]%')
    .order('tanggal', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id'))
}

export async function updateExpense(id, payload, editedBy) {
  const { data, error } = await supabase
    .from('expenses')
    .update({ ...payload, edited_by: editedBy, edited_at: new Date().toISOString() })
    .eq('id', id)
    .select()
  if (error) throw error
  return assertUpdated(data, 'Pengeluaran')
}

export async function deleteExpense(id) {
  const { error } = await supabase.from('expenses').delete().eq('id', id)
  if (error) throw error
}

// ── INCOME ─────────────────────────────────────────────────
export async function getIncome() {
  return fetchAll(() => supabase
    .from('income')
    .select('*')
    .not('sumber', 'like', '[AUDIT]%')
    .order('tanggal', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id'))
}

export async function updateIncome(id, payload, editedBy) {
  const { data, error } = await supabase
    .from('income')
    .update({ ...payload, edited_by: editedBy, edited_at: new Date().toISOString() })
    .eq('id', id)
    .select()
  if (error) throw error
  return assertUpdated(data, 'Pemasukan')
}

export async function deleteIncome(id) {
  const { error } = await supabase.from('income').delete().eq('id', id)
  if (error) throw error
}

// ── CASH RECORDS ───────────────────────────────────────────
export async function getCashRecords() {
  return fetchAll(() => supabase
    .from('cash_records')
    .select('*')
    .order('tanggal', { ascending: false })
    .order('id'))
}

export async function updateCashRecord(id, payload, editedBy) {
  const { data, error } = await supabase
    .from('cash_records')
    .update({ ...payload, edited_by: editedBy, edited_at: new Date().toISOString() })
    .eq('id', id)
    .select()
  if (error) throw error
  return assertUpdated(data, 'Tarik tunai')
}

export async function deleteCashRecord(id) {
  const { error } = await supabase.from('cash_records').delete().eq('id', id)
  if (error) throw error
}

// ── BUDGET PLANS ───────────────────────────────────────────
export async function getBudgetPlans() {
  const { data, error } = await supabase
    .from('budget_plans')
    .select('*')
    .order('tahun', { ascending: true })
  if (error) throw error
  return data || []
}

export async function upsertBudgetPlan(payload, editedBy) {
  const { data, error } = await supabase
    .from('budget_plans')
    .upsert({ ...payload, edited_by: editedBy, edited_at: new Date().toISOString() }, { onConflict: 'kategori,bulan,tahun' })
    .select()
  if (error) throw error
  return data
}

// ── ACCOUNTS ───────────────────────────────────────────────
export async function getAccounts() {
  const { data, error } = await supabase
    .from('accounts')
    .select('id, user_id, name, type, balance, balance_set_at, balance_set_by, is_active')
    .eq('is_active', true)
    .order('name')
  if (error) throw error
  return data || []
}

// Saldo hanya bisa diubah lewat fungsi database ini, yang sekaligus mencatat riwayatnya.
export async function setAccountBalance(accountId, balance, oldBalance, reason) {
  const { error } = await supabase.rpc('set_account_balance', {
    p_account_id: accountId,
    p_new: balance,
    p_old: oldBalance,
    p_reason: reason,
  })
  if (error) throw error
}

export async function getBalanceChanges(accountId) {
  const { data, error } = await supabase
    .from('balance_changes')
    .select('*')
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data || []
}

export async function findAccountId(userId, bankName) {
  const { data, error } = await supabase
    .from('accounts')
    .select('id')
    .eq('user_id', userId)
    .eq('name', bankName)
    .single()
  if (error || !data) {
    throw new Error(`Rekening "${bankName}" tidak ditemukan untuk user ini.`)
  }
  return data.id
}

// ── TRANSFERS ──────────────────────────────────────────────
export async function getTransfers() {
  return fetchAll(() => supabase
    .from('transfers')
    .select('*')
    .order('tanggal', { ascending: false })
    .order('id'))
}

// Catatan: sinkronisasi row expense "Biaya Admin" (kategori otomatis dari
// biaya_admin transfer) SEKARANG ditangani otomatis oleh trigger database
// (trg_sync_admin_fee_expense) tiap kali baris di tabel transfers
// di-insert/update/delete — bukan lagi dari kode JS di sini. Ini penting
// karena transfer boleh dicatat oleh pengirim ATAU penerima, sedangkan RLS
// expenses membatasi "cuma bisa nulis atas nama diri sendiri" — trigger yang
// jalan sebagai SECURITY DEFINER-lah yang menjembatani ini dengan aman
// (lihat migrasi tighten_rls_own_data_only & replace_rpc_with_trigger...).

export async function insertTransfer(payload, editedBy) {
  const { from_user, to_user, from_bank, to_bank } = payload
  const [fromAccountId, toAccountId] = await Promise.all([
    findAccountId(from_user, from_bank),
    findAccountId(to_user, to_bank),
  ])
  const { data, error } = await supabase
    .from('transfers')
    .insert([{
      ...payload,
      from_account_id: fromAccountId,
      to_account_id:   toAccountId,
      user_id:         editedBy,
      edited_by:       editedBy,
      edited_at:       new Date().toISOString(),
    }])
    .select()
  if (error) throw error
  return data
}

export async function updateTransfer(id, payload, editedBy) {
  const { from_user, to_user, from_bank, to_bank } = payload
  const [fromAccountId, toAccountId] = await Promise.all([
    findAccountId(from_user, from_bank),
    findAccountId(to_user, to_bank),
  ])
  const { data, error } = await supabase
    .from('transfers')
    .update({
      ...payload,
      from_account_id: fromAccountId,
      to_account_id:   toAccountId,
      edited_by:       editedBy,
      edited_at:       new Date().toISOString(),
    })
    .eq('id', id)
    .select()
  if (error) throw error
  return data
}

export async function deleteTransfer(id) {
  // Row expense "Biaya Admin" yang terhubung otomatis ikut terhapus lewat
  // trigger database (trg_transfers_delete_fee) — tidak perlu dihapus manual di sini lagi.
  const { error } = await supabase.from('transfers').delete().eq('id', id)
  if (error) throw error
}

// ── ALL DATA (untuk dashboard) ─────────────────────────────
export async function getAllDashboardData() {
  const [expenses, income, cashRecords, budgetPlans, profiles, transfers, accounts] = await Promise.all([
    getExpenses(),
    getIncome(),
    getCashRecords(),
    getBudgetPlans(),
    getAllProfiles(),
    getTransfers(),
    getAccounts(),
  ])
  return { expenses, income, cashRecords, budgetPlans, profiles, transfers, accounts }
}
