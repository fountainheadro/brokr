# ============================================================================
# BROKR — Phase 10 Stage B/C Trigger-Based Optional Infrastructure Module
# ============================================================================
# Zero resources are created unless their specific opt-in flag is explicitly
# set to `true` after objective metrics cross Section 4 upgrade thresholds.
# ============================================================================

locals {
  prefix = "brokr-${var.environment}"
}

# 1. Optional Memorystore Redis (Direct VPC Egress — $0 VPC connector fee)
# Failure semantics enforced in app code (src/core/scale/svc_redis-resilience.ts):
#   - Cache: fail-open with singleflight coalescing
#   - Rate limit: fail-safe conservative local sliding-window cap
#   - Auth/Revocation: fail-closed to live Firestore (503 if Firestore unavailable)
#   - Locks/Idempotency: Firestore transactional leases remain authoritative
resource "google_project_service" "redis_api" {
  count              = var.enable_redis ? 1 : 0
  project            = var.project_id
  service            = "redis.googleapis.com"
  disable_on_destroy = false
}

resource "google_redis_instance" "shared_cache" {
  count              = var.enable_redis ? 1 : 0
  project            = var.project_id
  region             = var.region
  name               = "${local.prefix}-redis"
  display_name       = "BROKR ${upper(var.environment)} Shared Cache & Rate-Limit Store"
  tier               = var.redis_tier
  memory_size_gb     = var.redis_memory_size_gb
  redis_version      = "REDIS_7_0"
  authorized_network = "projects/${var.project_id}/global/networks/${var.vpc_network_id}"
  connect_mode       = "DIRECT_PEERING"
  auth_enabled       = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"

  redis_configs = {
    maxmemory-policy = "allkeys-lru"
  }

  depends_on = [google_project_service.redis_api]
}

# 2. Optional Cloud CDN Backend Bucket (Offloads /public/shares/* immutable GCS media)
resource "google_compute_backend_bucket" "public_media_cdn" {
  count       = var.enable_cdn ? 1 : 0
  project     = var.project_id
  name        = "${local.prefix}-public-media-cdn"
  description = "Phase 10 Stage B Cloud CDN backend bucket for immutable public share galleries & OG images"
  bucket_name = var.app_storage_bucket_name
  enable_cdn  = true

  cdn_policy {
    cache_mode        = "USE_ORIGIN_HEADERS"
    default_ttl       = 86400
    max_ttl           = 31536000
    client_ttl        = 86400
    negative_caching  = true
    serve_while_stale = 86400
  }
}

# 3. Optional Dedicated Scrape Worker (Cloud Run v2 — Isolates Puppeteer Chromium RAM)
# Scale-to-zero (min=0), strict concurrency=2, OIDC-only ingress (never public allUsers).
resource "google_cloud_run_v2_service" "scrape_worker" {
  count    = var.enable_scrape_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = "${local.prefix}-scrape-worker"
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account                  = var.runtime_service_account_email
    max_instance_request_concurrency = 2
    timeout                          = "180s"

    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }

    containers {
      image = var.container_image

      resources {
        limits = {
          cpu    = "2"
          memory = "2Gi"
        }
        cpu_idle = true
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "WORKER_ROLE"
        value = "scrape"
      }
      env {
        name  = "ENABLE_IN_PROCESS_SCHEDULERS"
        value = "false"
      }
      env {
        name  = "SCRAPE_MAX_CONCURRENT_BROWSERS"
        value = "2"
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "scrape_worker_oidc_invoker" {
  count    = var.enable_scrape_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.scrape_worker[0].name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.worker_invoker_service_account_email}"
}

# 4. Optional Dedicated AI Worker (Cloud Run v2 — I/O-Bound Gemini Extraction & Portal Sync)
resource "google_cloud_run_v2_service" "ai_worker" {
  count    = var.enable_ai_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = "${local.prefix}-ai-worker"
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account                  = var.runtime_service_account_email
    max_instance_request_concurrency = 20
    timeout                          = "300s"

    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }

    containers {
      image = var.container_image

      resources {
        limits = {
          cpu    = "1"
          memory = "1Gi"
        }
        cpu_idle = true
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "WORKER_ROLE"
        value = "ai"
      }
      env {
        name  = "ENABLE_IN_PROCESS_SCHEDULERS"
        value = "false"
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "ai_worker_oidc_invoker" {
  count    = var.enable_ai_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.ai_worker[0].name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.worker_invoker_service_account_email}"
}

# 5. Optional Dedicated Media Worker (Cloud Run v2 — CPU/RAM-Bound Image & OG Transforms)
resource "google_cloud_run_v2_service" "media_worker" {
  count    = var.enable_media_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = "${local.prefix}-media-worker"
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account                  = var.runtime_service_account_email
    max_instance_request_concurrency = 4
    timeout                          = "120s"

    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }

    containers {
      image = var.container_image

      resources {
        limits = {
          cpu    = "2"
          memory = "2Gi"
        }
        cpu_idle = true
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "WORKER_ROLE"
        value = "media"
      }
      env {
        name  = "ENABLE_IN_PROCESS_SCHEDULERS"
        value = "false"
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "media_worker_oidc_invoker" {
  count    = var.enable_media_worker ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.media_worker[0].name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.worker_invoker_service_account_email}"
}

# 6. Optional BigQuery Billing Export Dataset (Exact Per-Agency Cost Attribution > $250/mo)
resource "google_bigquery_dataset" "billing_attribution" {
  count                       = var.enable_bigquery_billing_export ? 1 : 0
  project                     = var.project_id
  dataset_id                  = "brokr_${var.environment}_billing_attribution"
  friendly_name               = "BROKR ${upper(var.environment)} GCP Billing Attribution"
  description                 = "Phase 10 Stage B BigQuery dataset for GCP Cloud Billing export & unit economics"
  location                    = "EU"
  default_table_expiration_ms = 31536000000 # 365 days
}
