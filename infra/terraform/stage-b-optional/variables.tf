# Phase 10 — Stage B/C Opt-In Terraform Module Variables
# CRITICAL BUDGET GUARDRAIL: Every Stage B/C feature flag MUST default to false.
# Enable ONLY after measured operational telemetry fires the objective trigger
# documented in docs/architecture/doc_phase10-scale-validation-report.md.

variable "project_id" {
  description = "Google Cloud / Firebase Project ID"
  type        = string
}

variable "region" {
  description = "Primary European region matching Stage A Cloud Run service"
  type        = string
}

variable "environment" {
  description = "Deployment environment label (staging or prod)"
  type        = string
}

variable "container_image" {
  description = "Immutable Artifact Registry container image URI shared across worker targets"
  type        = string
}

variable "runtime_service_account_email" {
  description = "Least-privilege runtime Service Account email from Stage A"
  type        = string
}

variable "worker_invoker_service_account_email" {
  description = "OIDC Worker Invoker Service Account email from Stage A"
  type        = string
}

variable "app_storage_bucket_name" {
  description = "Existing GCS media bucket attached to optional Cloud CDN backend bucket"
  type        = string
}

# --- OPT-IN STAGE B / STAGE C INFRASTRUCTURE FLAGS (ALL DEFAULT FALSE) ---

variable "enable_redis" {
  description = "Stage B Trigger: Sustained >= 3 replicas AND (Firestore metadata read spend > $40/mo OR multi-instance rate-limit drift)"
  type        = bool
  default     = false
}

variable "redis_tier" {
  description = "Memorystore Redis tier: BASIC (Stage B ~$36/mo) or STANDARD_HA (Stage C >= 20 agencies / >= 99.9% SLA)"
  type        = string
  default     = "BASIC"

  validation {
    condition     = contains(["BASIC", "STANDARD_HA"], var.redis_tier)
    error_message = "redis_tier must be either 'BASIC' or 'STANDARD_HA'."
  }
}

variable "redis_memory_size_gb" {
  description = "Memorystore Redis memory size in GB"
  type        = number
  default     = 1
}

variable "vpc_network_id" {
  description = "Authorized VPC network ID for Direct VPC Egress ($0 connector fee) when enable_redis = true"
  type        = string
  default     = "default"
}

variable "enable_cdn" {
  description = "Stage B Trigger: Public media egress > 200 GiB/mo OR > 50,000 public share/OG views/mo"
  type        = bool
  default     = false
}

variable "enable_scrape_worker" {
  description = "Stage B Trigger: Core API p95 degrades >= 2x during scraping OR > 1 OOM/week OR >= 100 scrapes/day"
  type        = bool
  default     = false
}

variable "enable_ai_worker" {
  description = "Stage B Trigger: > 1,000 async AI jobs/day with Cloud Tasks queue wait > 30s"
  type        = bool
  default     = false
}

variable "enable_media_worker" {
  description = "Stage B Trigger: > 2,000 image transforms/day with Cloud Tasks queue wait > 30s"
  type        = bool
  default     = false
}

variable "enable_bigquery_billing_export" {
  description = "Stage B Trigger: Monthly cloud spend > $250/mo OR > 10 agencies requiring exact billing attribution"
  type        = bool
  default     = false
}

variable "stage_b_canary_percent" {
  description = "Progressive canary traffic split (0..100) for newly enabled Stage B worker services (10 -> 50 -> 100)"
  type        = number
  default     = 0

  validation {
    condition     = var.stage_b_canary_percent >= 0 && var.stage_b_canary_percent <= 100
    error_message = "stage_b_canary_percent must be between 0 and 100."
  }
}
