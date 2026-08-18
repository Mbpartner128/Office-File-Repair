import type { OfrApi } from '@shared/api'

declare global {
  interface Window {
    api: OfrApi
  }
}

export {}
