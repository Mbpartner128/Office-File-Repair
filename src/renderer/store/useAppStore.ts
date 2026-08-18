import { create } from 'zustand'
import type { WorkerResult } from '@shared/worker-protocol'
import i18n from '../i18n'

export type DiagnoseResponse = WorkerResult<'diagnose'>
export type Diagnosis = DiagnoseResponse['diagnosis']
export type PartDiagnosis = Diagnosis['parts'][number]
export type OverallStatus = Diagnosis['overall']
export type PreviewResult = DiagnoseResponse['preview']

export type View = 'home' | 'repair' | 'history' | 'settings' | 'license'
export type Lang = 'ja' | 'en'

export interface FileEntry {
  id: string
  path: string
  name: string
  ext: string
  status: 'diagnosing' | 'done' | 'error'
  response?: DiagnoseResponse
  error?: string
}

const LANG_KEY = 'ofr.lang'

function baseName(path: string): string {
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || path
}

function extName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

interface AppState {
  view: View
  files: FileEntry[]
  selectedId: string | null
  language: Lang

  setView: (view: View) => void
  setLanguage: (lang: Lang) => void
  initLanguage: () => Promise<void>
  selectFile: (id: string) => void
  removeFile: (id: string) => void
  clearFiles: () => void
  addPaths: (paths: string[]) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  view: 'home',
  files: [],
  selectedId: null,
  language: (i18n.language as Lang) ?? 'en',

  setView: (view) => set({ view }),

  setLanguage: (lang) => {
    void i18n.changeLanguage(lang)
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      /* storage may be unavailable */
    }
    set({ language: lang })
  },

  initLanguage: async () => {
    let lang: Lang | null = null
    try {
      const stored = localStorage.getItem(LANG_KEY)
      if (stored === 'ja' || stored === 'en') lang = stored
    } catch {
      /* ignore */
    }
    if (!lang) {
      // First run: follow the OS locale (§5).
      try {
        const locale = await window.api.getLocale()
        lang = locale.toLowerCase().startsWith('ja') ? 'ja' : 'en'
      } catch {
        lang = 'en'
      }
    }
    get().setLanguage(lang)
  },

  selectFile: (id) => set({ selectedId: id }),

  removeFile: (id) =>
    set((s) => {
      const files = s.files.filter((f) => f.id !== id)
      const selectedId = s.selectedId === id ? (files[0]?.id ?? null) : s.selectedId
      return { files, selectedId }
    }),

  clearFiles: () => set({ files: [], selectedId: null }),

  addPaths: (paths) => {
    const existing = new Set(get().files.map((f) => f.path))
    const fresh = paths.filter((p) => p && !existing.has(p))
    if (fresh.length === 0) return

    const entries: FileEntry[] = fresh.map((path) => {
      const name = baseName(path)
      return { id: crypto.randomUUID(), path, name, ext: extName(name), status: 'diagnosing' }
    })

    set((s) => ({
      files: [...s.files, ...entries],
      selectedId: s.selectedId ?? entries[0]?.id ?? null,
      view: 'repair',
    }))

    for (const entry of entries) void runDiagnosis(entry.id, entry.path, set)
  },
}))

async function runDiagnosis(
  id: string,
  path: string,
  set: (fn: (s: AppState) => Partial<AppState>) => void,
): Promise<void> {
  try {
    const response = await window.api.diagnose(path)
    set((s) => ({
      files: s.files.map((f) =>
        f.id === id
          ? {
              ...f,
              status: 'done',
              response,
              name: response.fileInfo.name,
              ext: response.fileInfo.ext.replace(/^\./, '').toLowerCase(),
            }
          : f,
      ),
    }))
  } catch (err) {
    set((s) => ({
      files: s.files.map((f) =>
        f.id === id ? { ...f, status: 'error', error: (err as Error).message } : f,
      ),
    }))
  }
}
