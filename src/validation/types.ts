export interface ValidationCheck {
  name: string
  ok: boolean
  detail?: string
}

export interface ValidationResult {
  valid: boolean
  checks: ValidationCheck[]
}
