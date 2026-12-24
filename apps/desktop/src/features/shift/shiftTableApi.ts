// [シフト管理表] 会社のコンソール用。0430（company_shift_load / save / set_patterns）。
import type { ShiftPattern } from '@mamorai/input-core'
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient.js'

export interface ShiftTableData {
  canEdit: boolean
  published: boolean
  patterns: ShiftPattern[]
  staff: { no: string; name: string }[]
  grid: Record<string, string[]>
  hopes: { staffNo: string; days: Record<string, string>; note: string | null }[]
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('シフト管理表は、本番（データベースにつないだ状態）で使えます')
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

interface PatternRow { key: string; label: string; start: string; end: string; break_min: number; working: boolean }
const fromRow = (p: PatternRow): ShiftPattern => ({ key: p.key, label: p.label, start: p.start, end: p.end, breakMin: p.break_min, working: p.working })

export async function loadShiftTable(siteId: string, ym: string): Promise<ShiftTableData> {
  const j = await rpc<{ can_edit: boolean; published: boolean; patterns: PatternRow[]; staff: { no: string; name: string }[]; grid: Record<string, string[]>; hopes: { staff_no: string; days: Record<string, string>; note: string | null }[] }>(
    'company_shift_load', { p_site: siteId, p_ym: ym })
  return { canEdit: j.can_edit, published: j.published, patterns: j.patterns.map(fromRow), staff: j.staff, grid: j.grid, hopes: j.hopes.map((h) => ({ staffNo: h.staff_no, days: h.days, note: h.note })) }
}

export async function saveShiftTable(siteId: string, ym: string, grid: Record<string, string[]>): Promise<void> {
  await rpc('company_shift_save', { p_site: siteId, p_ym: ym, p_grid: grid })
}

export async function savePatterns(patterns: ShiftPattern[]): Promise<void> {
  await rpc('company_shift_set_patterns', { p_patterns: patterns.map((p) => ({ key: p.key, label: p.label, start: p.start, end: p.end, break_min: p.breakMin, working: p.working })) })
}

export async function setPublished(siteId: string, ym: string, published: boolean): Promise<void> {
  await rpc('company_shift_set_published', { p_site: siteId, p_ym: ym, p_published: published })
}
