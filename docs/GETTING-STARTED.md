# Doer IAM — Getting Started (Local Development)

> **Version**: 2.0 | **Last updated**: 2026-03-01
>
> Step-by-step guide to set up the entire Doer IAM system from scratch on a local machine.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Database Setup](#2-database-setup)
3. [Start Docker Infrastructure](#3-start-docker-infrastructure)
4. [Start Keycloak](#4-start-keycloak)
5. [Configure Keycloak Realm](#5-configure-keycloak-realm)
6. [Start Auth Service](#6-start-auth-service)
7. [Configure APISIX Routes](#7-configure-apisix-routes)
8. [Start Admin Portal](#8-start-admin-portal)
9. [Create a Product (Multi-Service)](#9-create-a-product-multi-service)
10. [Add Microservices to the Product](#10-add-microservices-to-the-product)
11. [Configure Gateway RBAC Rules](#11-configure-gateway-rbac-rules)
12. [Create a Tenant](#12-create-a-tenant)
13. [Start Demo Microservices](#13-start-demo-microservices)
14. [Test the System](#14-test-the-system)
15. [Using the Postman Collection](#15-using-the-postman-collection)
16. [Full Reset (Clean Slate)](#16-full-reset-clean-slate)
17. [Service Ports Reference](#17-service-ports-reference)
18. [Default Credentials](#18-default-credentials)
19. [RBAC Architecture](#19-rbac-architecture)

---

## 1. Prerequisites

| Dependency     | Version   | Notes                                          |
| -------------- | --------- | ---------------------------------------------- |
| Node.js        | >= 18     | For auth-service, admin-portal, demo products  |
| PostgreSQL     | >= 15     | Local install, accessible via `psql`            |
| Docker         | >= 24     | For Redis, APISIX, etcd, Prometheus, Grafana   |
| Java           | >= 21     | Keycloak runtime                               |
| Keycloak       | 26.5.4    | Pre-downloaded at `keycloak-26.5.4/`           |

Make sure PostgreSQL is running and you can connect:

```bash
psql -U anis -d postgres -c "SELECT 1;"
```

---

## 2. Database Setup

Create the database roles and databases:

```bash
psql -U anis -d postgres <<'SQL'
-- Keycloak database
CREATE ROLE keycloak_user WITH LOGIN PASSWORD 'keycloak_pass_2026';
CREATE DATABASE keycloak OWNER keycloak_user;

-- Auth service database
CREATE ROLE doer_auth_user WITH LOGIN PASSWORD 'doer_auth_pass';
CREATE DATABASE doer_auth OWNER doer_auth_user;
SQL
```

Verify:

```bash
psql -U anis -d postgres -c "\l" | grep -E "keycloak|doer_auth"
```

---

## 3. Start Docker Infrastructure

This starts Redis, etcd, APISIX, Prometheus, and Grafana:

```bash
cd ~/code/IAM
docker compose up -d
```

Verify all containers are running:

```bash
docker compose ps
```

Expected containers: `doer-redis`, `doer-etcd`, `doer-apisix`, `doer-prometheus`, `doer-grafana`.

---

## 4. Start Keycloak

```bash
cd ~/code/IAM
bash scripts/start-keycloak.sh
```

Wait until you see `Keycloak ... started in Xs` in the log output.

Then bootstrap the admin user (only needed on fresh DB):

```bash
~/code/IAM/keycloak-26.5.4/bin/kc.sh bootstrap-admin user --username admin --password admin
```

Verify by opening **http://localhost:8080** and logging in with `admin` / `admin`.

---

## 5. Configure Keycloak Realm

The setup script is idempotent — safe to run multiple times:

```bash
cd ~/code/IAM
bash scripts/setup-realm.sh
```

This creates:
- **Realm**: `doer`
- **Realm roles**: `platform_admin`, `tenant_admin`, `tenant_employee`, `end_user`
- **Clients**: `doer-auth-svc` (service account), `doer-admin` (admin portal)
- **Admin user**: assigned `platform_admin` role
- **Organizations** feature enabled on the realm

---

## 6. Start Auth Service

```bash
cd ~/code/IAM/services/auth-service
npm install   # first time only
npm run start:dev
```

The service:
- Runs on **port 3001**
- Auto-runs TypeORM migrations (creates tables in `doer_auth`, including `product_services` and `service_route_rules`)
- Connects to Keycloak via service account (`doer-auth-svc`)
- Swagger docs at **http://localhost:3001/api/docs**

---

## 7. Configure APISIX Routes

```bash
cd ~/code/IAM
bash config/apisix/setup-routes.sh
```

This configures:
- Route 1: Auth service public endpoints (`/api/auth/*`)
- Route 2: Auth service admin endpoints (`/api/admin/*`, `/api/tenants/*`)
- Route 3: Admin portal static files

> **Note**: Product microservice routes are created automatically by the auth service when you add services to a product (Step 10). You do NOT need to manually configure APISIX routes for product microservices.

---

## 8. Start Admin Portal

```bash
cd ~/code/IAM/services/admin-portal
npm install   # first time only
npm run dev
```

Open **http://localhost:5174** and log in with `admin` / `admin` (platform admin).

---

## 9. Create a Product (Multi-Service)

Products now support **multi-service routing** — a single product can have multiple backend microservices, each with its own APISIX route and gateway-level RBAC rules.

In the Admin Portal, navigate to **Products > Create New Product**.

### Product Info

| Field        | Value                     |
| ------------ | ------------------------- |
| Name         | `Doer Visa`               |
| Slug         | `doer-visa`               |
| Description  | `Visa application system` |

### Infrastructure

| Field        | Value                     |
| ------------ | ------------------------- |
| Frontend URL | `http://localhost:5173`    |

For **Routing Mode**, select **Multi-Service** (instead of the legacy "Single Backend").

> **Single Backend vs Multi-Service:**
> - **Single Backend**: One backend URL + port. All API routes go to one service. (Legacy mode, still supported.)
> - **Multi-Service**: Multiple microservices, each with its own host, port, and base path. Each gets a separate APISIX route with optional gateway-level RBAC.

When using Multi-Service mode, you do NOT fill in Backend Host/Port on this page. Instead, you add services after creation (Step 10).

### Permissions (Step 1)

Define the granular capabilities:

| Permission             | Description                         |
| ---------------------- | ----------------------------------- |
| `create_application`   | Submit new visa applications        |
| `view_application`     | View visa applications              |
| `process_application`  | Process visa applications           |
| `approve_application`  | Approve or reject applications      |
| `manage_all`           | Full administrative access          |

### Roles (Step 2)

Define roles that bundle permissions:

| Role       | Description      | Permissions                                                                              |
| ---------- | ---------------- | ---------------------------------------------------------------------------------------- |
| `admin`    | Full access      | `create_application`, `view_application`, `process_application`, `approve_application`, `manage_all` |
| `employee` | Can process      | `create_application`, `view_application`, `process_application`                          |
| `student`  | Can apply & view | `create_application`, `view_application`                                                 |

### Default Role (Step 3)

Select **`student`** as the default role for self-registration.

Click **Create Product**.

---

## 10. Add Microservices to the Product

After creating the product, go to **Products > Doer Visa > Services** tab.

Click **Add Service** for each microservice:

### Service 1: Visa Management

| Field     | Value           |
| --------- | --------------- |
| Name      | `Visa Management` |
| Slug      | `visa-mgmt`    |
| Host      | `localhost`     |
| Port      | `4001`          |
| Base Path | `/applications` |

### Service 2: Document Management

| Field     | Value           |
| --------- | --------------- |
| Name      | `Document Management` |
| Slug      | `doc-mgmt`     |
| Host      | `localhost`     |
| Port      | `4002`          |
| Base Path | `/documents`    |

When each service is added, the auth service automatically:
1. Creates an APISIX route for the service (e.g., `product-doer-visa-svc-visa-mgmt`)
2. Configures the `openid-connect` plugin for JWT validation
3. Injects a Lua function that extracts user identity from the JWT and sets headers (`X-User-Id`, `X-User-Email`, `X-Client-Roles`, `X-Organization-Id`, etc.)

The resulting APISIX routes:
- `http://localhost:9080/api/visa/applications/*` → `localhost:4001`
- `http://localhost:9080/api/visa/documents/*` → `localhost:4002`

The path format is: `/api/{product-slug-prefix}/{basePath}` — the product slug `doer-visa` becomes prefix `visa`.

---

## 11. Configure Gateway RBAC Rules

RBAC rules enforce role-based access **at the API gateway level** (APISIX), before requests reach your backend services. This is optional — services with no rules allow all authenticated requests through ("open service").

In the **Services** tab, expand a service to see its rules, then click **Add Rule**.

### Example Rules for Visa Management

| Path Pattern | HTTP Methods | Required Roles | Match Type | Description |
|-------------|-------------|---------------|-----------|-------------|
| `/` | `POST` | `create_application`, `manage_all` | Any | Submit a new application |
| `/` | `GET` | `view_application`, `manage_all` | Any | List applications |
| `/*` | `GET` | `view_application`, `manage_all` | Any | Get single application |
| `/*/process` | `PUT` | `process_application`, `manage_all` | Any | Process an application |
| `/*/approve` | `PUT` | `approve_application`, `manage_all` | Any | Approve an application |
| `/*/reject` | `PUT` | `approve_application`, `manage_all` | Any | Reject an application |

### Example Rules for Document Management

| Path Pattern | HTTP Methods | Required Roles | Match Type | Description |
|-------------|-------------|---------------|-----------|-------------|
| `/` | `POST` | `create_application`, `manage_all` | Any | Upload a document |
| `/` | `GET` | `view_application`, `manage_all` | Any | List documents |
| `/*` | `GET` | `view_application`, `manage_all` | Any | Get single document |
| `/*/verify` | `PUT` | `process_application`, `manage_all` | Any | Verify a document |
| `/*/reject` | `PUT` | `process_application`, `manage_all` | Any | Reject a document |

### How Gateway RBAC Works

```
Request arrives at APISIX
    │
    ├── 1. JWT validated via openid-connect plugin
    │
    ├── 2. Lua function runs (serverless-pre-function):
    │       ├── Decode X-Userinfo → inject headers
    │       ├── If user has `platform_admin` realm role → ALLOW (bypass)
    │       ├── If no rules configured for this service → ALLOW (open)
    │       ├── Match request method + path against rules:
    │       │     ├── "any" match type: user needs ANY of the required roles
    │       │     └── "all" match type: user needs ALL of the required roles
    │       └── No rule matched → 403 DEFAULT-DENY
    │
    └── 3. Request forwarded to backend with identity headers
```

**Key behaviors:**
- **`platform_admin` bypass**: Users with the `platform_admin` realm role always pass gateway RBAC.
- **Open service**: If a service has zero rules, all authenticated requests are allowed through.
- **Default-deny**: If a service has rules but none match the current request, it returns `403 Forbidden`.
- **Path patterns**: `*` matches a single path segment, `**` matches multiple segments.

After adding rules, click the **Sync** button on the service to push the updated Lua function to APISIX.

---

## 12. Create a Tenant

In the Admin Portal, navigate to **Tenants > Create Tenant**.

| Field          | Value               |
| -------------- | ------------------- |
| Product        | `doer-visa`         |
| Tenant Name    | `ACME Corp`         |
| Alias          | `acme`              |
| Admin Email    | `admin@acme.com`    |
| Admin Password | `Test1234@pass`     |

This creates:
- A Keycloak organization named `acme`
- A tenant admin user (`admin@acme.com`) with `tenant_admin` role and `admin` client role
- Email is auto-verified

---

## 13. Start Demo Microservices

The demo microservices are lightweight Express servers that read identity from APISIX-injected headers (zero JWT logic).

Open two new terminals:

**Terminal — Visa Management API (port 4001):**

```bash
cd ~/code/IAM/dummy-products/visa-mgmt
npm install   # first time only
npm run dev
```

Health check: `curl http://localhost:4001/api/visa/applications/health`

**Terminal — Document Management API (port 4002):**

```bash
cd ~/code/IAM/dummy-products/doc-mgmt
npm install   # first time only
npm run dev
```

Health check: `curl http://localhost:4002/api/visa/documents/health`

### What These Services Provide

**Visa Management** (`visa-mgmt` on port 4001):
- `POST /api/visa/applications` — Create visa application
- `GET /api/visa/applications` — List applications (org-scoped)
- `GET /api/visa/applications/:id` — Get single application
- `PUT /api/visa/applications/:id/process` — Process application
- `PUT /api/visa/applications/:id/approve` — Approve application
- `PUT /api/visa/applications/:id/reject` — Reject application
- `DELETE /api/visa/applications/:id` — Delete application

**Document Management** (`doc-mgmt` on port 4002):
- `POST /api/visa/documents` — Upload document (simulated)
- `GET /api/visa/documents` — List documents (org-scoped)
- `GET /api/visa/documents/:id` — Get single document
- `PUT /api/visa/documents/:id/verify` — Verify document
- `PUT /api/visa/documents/:id/reject` — Reject document
- `DELETE /api/visa/documents/:id` — Delete document

Both services:
- Read user identity from APISIX headers (`X-User-Id`, `X-User-Email`, `X-Client-Roles`, `X-Organization-Id`)
- Use in-memory stores (data resets on restart)
- Apply organization-based data isolation (users only see their org's data)
- Have their own middleware-level role checks as a second layer of defense

---

## 14. Test the System

### Get an Access Token

First, get a token for the tenant admin user:

```bash
TOKEN=$(curl -sf -X POST "http://localhost:8080/realms/doer/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "client_id=doer-visa" \
  -d "grant_type=password" \
  -d "username=admin@acme.com" \
  -d "password=Test1234@pass" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

echo $TOKEN | cut -c1-50  # verify token is not empty
```

> **Note**: Direct access grants (`grant_type=password`) must be temporarily enabled on the `doer-visa` client in Keycloak for this to work. In production, use Authorization Code + PKCE flow via the frontend.

### Test via APISIX Gateway

All requests go through APISIX at **port 9080** (not directly to the backend ports):

```bash
# Check identity (via APISIX → visa-mgmt)
curl -sf http://localhost:9080/api/visa/applications/me \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool

# Create a visa application
curl -sf -X POST http://localhost:9080/api/visa/applications \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"applicantName":"John Doe","visaType":"tourist","destination":"France"}' \
  | python3 -m json.tool

# List applications
curl -sf http://localhost:9080/api/visa/applications \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool

# Upload a document
curl -sf -X POST http://localhost:9080/api/visa/documents \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"fileName":"passport.pdf","fileType":"application/pdf","fileSize":1024}' \
  | python3 -m json.tool

# List documents
curl -sf http://localhost:9080/api/visa/documents \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### Test Gateway RBAC Enforcement

If you configured RBAC rules (Step 11), test that unauthorized requests are blocked:

```bash
# 1. Create a user with only "student" role (create_application + view_application)
#    via Admin Portal → Tenants → ACME Corp → Users → Add User

# 2. Get a token for that user
STUDENT_TOKEN=$(curl -sf -X POST "http://localhost:8080/realms/doer/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "client_id=doer-visa" \
  -d "grant_type=password" \
  -d "username=student@acme.com" \
  -d "password=Test1234@pass" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# 3. This should work (student has create_application):
curl -sf -X POST http://localhost:9080/api/visa/applications \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"applicantName":"Jane Doe","visaType":"work","destination":"Germany"}'
# Expected: 201 Created

# 4. This should be BLOCKED at the gateway (student lacks process_application):
curl -sf -o /dev/null -w "%{http_code}" -X PUT \
  http://localhost:9080/api/visa/applications/some-id/process \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'
# Expected: 403 Forbidden (blocked by APISIX Lua, never reaches backend)
```

### Test Platform Admin Bypass

Platform admins always pass gateway RBAC regardless of rules:

```bash
# Get platform admin token
ADMIN_TOKEN=$(curl -sf -X POST "http://localhost:8080/realms/doer/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "client_id=doer-admin" \
  -d "grant_type=password" \
  -d "username=admin" \
  -d "password=admin" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# This passes gateway RBAC even without product roles:
curl -sf http://localhost:9080/api/visa/applications \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
```

---

## 15. Using the Postman Collection

A comprehensive Postman collection is available at `postman/Doer-IAM.postman_collection.json`.

### Import

1. Open Postman
2. Click **Import** → select `postman/Doer-IAM.postman_collection.json`
3. The collection includes pre-configured variables and auto-saving test scripts

### Collection Structure

| Folder | Endpoints | Description |
|--------|-----------|-------------|
| Authentication (Tokens) | 3 | Get tokens for platform admin, tenant admin, tenant user |
| Central Auth — Public | 4 | Registration, tenant lookup |
| Central Auth — Products | 15 | Product CRUD + microservice management + RBAC rules |
| Central Auth — Tenants | 5 | Tenant CRUD |
| Central Auth — Users | 6 | User management within tenants |
| Central Auth — Platform | 2 | Audit logs, platform stats |
| Visa Management (via APISIX) | 8 | Visa application CRUD through gateway |
| Document Management (via APISIX) | 7 | Document CRUD through gateway |

### Auto-Saved Variables

The collection test scripts auto-save IDs returned from create operations. For example, creating a product auto-saves `product_id`, creating a service auto-saves `service_visa_id`, etc. This means you can run requests sequentially without manually copying IDs.

### Recommended Order

1. **Authentication** → Get Platform Admin Token
2. **Products** → Create Product → Add Services → Add Rules
3. **Tenants** → Create Tenant
4. **Authentication** → Get Tenant Admin Token
5. **Visa Management** → Create/list/process applications
6. **Document Management** → Upload/list/verify documents

---

## 16. Full Reset (Clean Slate)

To wipe everything and start over:

```bash
# 1. Stop all running Node.js services (Ctrl+C in each terminal)

# 2. Stop Docker and remove volumes
cd ~/code/IAM && docker compose down -v

# 3. Kill Keycloak connections and drop databases
psql -U anis -d postgres -c "
  SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity
  WHERE datname IN ('keycloak', 'doer_auth')
    AND pid <> pg_backend_pid();
"

psql -U anis -d postgres <<'SQL'
DROP DATABASE IF EXISTS keycloak;
DROP DATABASE IF EXISTS doer_auth;
DROP ROLE IF EXISTS keycloak_user;
DROP ROLE IF EXISTS doer_auth_user;
SQL

# 4. Start fresh from Step 2
```

---

## 17. Service Ports Reference

| Service                 | Port  | URL                              |
| ----------------------- | ----- | -------------------------------- |
| Keycloak                | 8080  | http://localhost:8080             |
| Auth Service            | 3001  | http://localhost:3001             |
| Auth Service Docs       | 3001  | http://localhost:3001/api/docs    |
| Admin Portal            | 5174  | http://localhost:5174             |
| APISIX Gateway          | 9080  | http://localhost:9080             |
| APISIX Control          | 9092  | http://localhost:9092             |
| Visa Management API     | 4001  | http://localhost:4001             |
| Document Management API | 4002  | http://localhost:4002             |
| Redis                   | 6379  | localhost:6379                    |
| etcd                    | 2379  | localhost:2379                    |
| Grafana                 | 3000  | http://localhost:3000             |
| Prometheus              | 9090  | http://localhost:9090             |

### APISIX Gateway Routes (via product services)

| Gateway URL | Routes To | Backend |
|-------------|-----------|---------|
| `http://localhost:9080/api/auth/*` | Auth Service | localhost:3001 |
| `http://localhost:9080/api/admin/*` | Auth Service | localhost:3001 |
| `http://localhost:9080/api/visa/applications/*` | Visa Mgmt | localhost:4001 |
| `http://localhost:9080/api/visa/documents/*` | Doc Mgmt | localhost:4002 |

---

## 18. Default Credentials

| Account                | Username/Email     | Password         | Context         |
| ---------------------- | ------------------ | ---------------- | --------------- |
| Keycloak Admin Console | `admin`            | `admin`          | Keycloak UI     |
| Platform Admin (IAM)   | `admin`            | `admin`          | Admin Portal    |
| Tenant Admin (example) | `admin@acme.com`   | `Test1234@pass`  | Doer Visa       |

---

## 19. RBAC Architecture

The system implements a **two-layer RBAC model**: gateway-level enforcement (APISIX) + service-level enforcement (backend middleware).

### Layer 1: Gateway RBAC (APISIX)

```
                    ┌──────────────────────────────────┐
  Client Request    │           APISIX Gateway         │
  ───────────────►  │                                  │
                    │  1. JWT validated (openid-connect)│
                    │  2. Lua function runs:            │
                    │     ├─ Extract user identity      │
                    │     ├─ Inject X-User-* headers    │
                    │     ├─ platform_admin? → ALLOW    │
                    │     ├─ No rules? → ALLOW (open)   │
                    │     ├─ Match rule? → Check roles  │
                    │     └─ No match? → 403 DENY       │
                    │  3. Forward to upstream service    │
                    └───────────────┬──────────────────┘
                                    │
                    ┌───────────────▼──────────────────┐
                    │       Backend Microservice        │
                    │  Reads X-User-* headers           │
                    │  Applies org-scoped data filters  │
                    │  Additional role checks (optional)│
                    └──────────────────────────────────┘
```

### Layer 2: Application RBAC (Keycloak Composite Roles)

```
Permissions (granular capabilities)
    |
    v
Roles (groups of permissions)
    |
    v
Users (assigned roles, inherit permissions)
```

### How It Maps to Keycloak

| RBAC Concept | Keycloak Concept       | Example                    |
| ------------ | ---------------------- | -------------------------- |
| Permission   | Simple client role     | `create_application`       |
| Role         | Composite client role  | `employee`                 |
| User         | Keycloak user          | `john@acme.com`            |

### Multi-Service Routing

Each product can have multiple backend microservices:

```
Product: Doer Visa (slug: doer-visa)
├── Service: visa-mgmt
│   ├── Upstream: localhost:4001
│   ├── APISIX Route: /api/visa/applications/*
│   └── RBAC Rules: POST / requires create_application, ...
└── Service: doc-mgmt
    ├── Upstream: localhost:4002
    ├── APISIX Route: /api/visa/documents/*
    └── RBAC Rules: POST / requires create_application, ...
```

Each service gets its own APISIX route with its own set of RBAC rules. Rules are embedded as a Lua table in the `serverless-pre-function` plugin and regenerated whenever rules are added/updated/deleted.

### Token Behavior

When a user with role `employee` (which bundles `create_application` + `view_application`) logs in, their JWT contains:

```json
{
  "resource_access": {
    "doer-visa": {
      "roles": ["employee", "create_application", "view_application"]
    }
  }
}
```

Keycloak automatically expands composite roles, so both the role name AND all bundled permission names appear in the token. Gateway RBAC rules check against these expanded client roles.

### Product Creation Flow

1. **Platform admin** creates a product with permissions and roles
2. **Platform admin** adds microservices (host, port, base path) to the product
3. **Platform admin** configures RBAC rules per service (path pattern, HTTP methods, required roles)
4. **Platform admin** creates tenants with a tenant admin user
5. **Tenant admins** assign roles to users (not individual permissions)
6. **Self-registered users** automatically get the default role
7. **APISIX** enforces gateway RBAC on every request before it reaches any backend
