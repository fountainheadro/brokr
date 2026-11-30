# Database Access & Schema Conventions

## 1. Storage Structure
Cloud Firestore stores tenant data in isolated document subcollections:
```
/tenants/{tenant_id}
  ├── /users/{user_id}
  ├── /leads/{lead_id}          (Leads LR*/LB*, Properties PR*/PS*)
  ├── /contacts/{contact_id}    (Contacts C*)
  ├── /staff/{staff_id}         (Staff S* — standardized from legacy "personal")
  ├── /documents/{document_id}
  ├── /activities/{activity_id} (Activities & Viewings A*)
  ├── /tours/{tour_id}
  ├── /viewings/{viewing_id}
  ├── /notifications/{notification_id}
  ├── /fcm_tokens/{token_id}
  ├── /counters/{counter_id}
  └── /ai_usage/{usage_id}
```

## 2. Permanent Sequential Entity IDs
All entities receive a permanent, immutable sequential ID at creation starting from `1` per prefix (no temporary IDs):
- **Client Leads**: `LR1`, `LR2`, ... (Rent / Închiriere) and `LB1`, `LB2`, ... (Buy / Cumpărare)
- **Properties**: `PR1`, `PR2`, ... (Rent / Închiriere) and `PS1`, `PS2`, ... (Sale / Vânzare)
- **Contacts**: `C1`, `C2`, ...
- **Staff**: `S1`, `S2`, ...
- **Activities / Calendar Events**: `A1`, `A2`, ...

## 3. Global Collections (Super Admin)
- `/platform_plans/{plan_id}`: Plan definitions, pricing, module entitlements, and quota allowances.
- `/platform_audit_logs/{log_id}`: Global audit log for security events and plan modifications.

## 4. Entity & Field Casing Conventions
Every document written through `TenantScopedRepository` or `CrmTenantStoreService` uses canonical metadata fields (`id`, `tenant_id` / `tenantId`, `created_at` / `createdAt`, `updated_at` / `updatedAt`, `created_by` / `updated_by`, `deleted_at`).
Legacy `camelCase` and Romanian keys from earlier records are transparently normalized on read via `normalize_crm_document` and `normalize_crm_data` so zero existing data is lost.
