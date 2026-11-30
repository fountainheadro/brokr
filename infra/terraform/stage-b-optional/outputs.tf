output "redis_host" {
  description = "Memorystore Redis private IP (null when enable_redis = false)"
  value       = var.enable_redis ? google_redis_instance.shared_cache[0].host : null
}

output "redis_port" {
  description = "Memorystore Redis port (null when enable_redis = false)"
  value       = var.enable_redis ? google_redis_instance.shared_cache[0].port : null
}

output "public_media_cdn_backend_id" {
  description = "Cloud CDN Backend Bucket self-link (null when enable_cdn = false)"
  value       = var.enable_cdn ? google_compute_backend_bucket.public_media_cdn[0].id : null
}

output "scrape_worker_url" {
  description = "Internal OIDC Scrape Worker Cloud Run URL (null when enable_scrape_worker = false)"
  value       = var.enable_scrape_worker ? google_cloud_run_v2_service.scrape_worker[0].uri : null
}

output "ai_worker_url" {
  description = "Internal OIDC AI Worker Cloud Run URL (null when enable_ai_worker = false)"
  value       = var.enable_ai_worker ? google_cloud_run_v2_service.ai_worker[0].uri : null
}

output "media_worker_url" {
  description = "Internal OIDC Media Worker Cloud Run URL (null when enable_media_worker = false)"
  value       = var.enable_media_worker ? google_cloud_run_v2_service.media_worker[0].uri : null
}

output "bigquery_billing_dataset_id" {
  description = "BigQuery dataset ID for billing export (null when enable_bigquery_billing_export = false)"
  value       = var.enable_bigquery_billing_export ? google_bigquery_dataset.billing_attribution[0].dataset_id : null
}
