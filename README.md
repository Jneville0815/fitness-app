# fitness-app

A workout tracker: a React front end, a Go API, and the Helm charts that run
both on Kubernetes alongside MySQL and Redis.

Log lifts, track a training block day by day, calculate one-rep maxes, and keep
a collection of quotes. Three pieces that used to live in separate repositories
— which meant none of them, on its own, was a runnable thing.

---

## Contents

- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Running locally](#running-locally)
- [Deploying to Kubernetes](#deploying-to-kubernetes)
- [Configuration](#configuration)
- [API](#api)
- [Status](#status)

---

## Architecture

```mermaid
flowchart LR
    User(("Browser"))

    subgraph K8s["Kubernetes"]
        FE["<b>frontend</b><br/>React · nginx<br/>:3000"]
        BE["<b>backend</b><br/>Go · Fiber<br/>:9991"]
        DB[("<b>mysql</b><br/>:3306")]
        Cache[("<b>redis</b><br/>:6379")]
    end

    User --> FE
    FE -->|REST + JWT| BE
    BE -->|lifts, workouts, quotes| DB
    BE -->|refresh tokens| Cache
```

Each box is its own Helm chart in `charts/`, deployable independently. The API
issues a short-lived access token and a longer-lived refresh token; Redis holds
the refresh tokens so they can be revoked on logout without a database round
trip on every request.

---

## Repository layout

| Path | What's in it |
| --- | --- |
| `web/` | React app (Create React App, Material UI). Pages, shared components, and a thin axios layer in `src/api/`. |
| `api/` | Go API on Fiber. Controllers, queries and models under `app/`; routing, middleware and JWT handling under `pkg/`; database and cache setup under `platform/`. |
| `charts/` | Four Helm charts — `frontend`, `backend`, `mysql`, `redis`. |

The `web/` and `api/` histories were carried over intact when these were merged
into one repository, so `git log --follow` still works on files in both.

---

## Running locally

**API** — needs MySQL and Redis reachable, and the environment below:

```bash
cd api
cp .env.example .env   # then fill it in
go run main.go         # listens on :9991
```

**Web** — points at `http://localhost:2000/api` unless told otherwise:

```bash
cd web
npm install
REACT_APP_BACKEND_URL=http://localhost:9991/api npm start
```

---

## Deploying to Kubernetes

The charts assume images published as `jimmyneville/frontend` and
`jimmyneville/backend`; override `image.repository` for your own.

```bash
# Data layer first — the API expects both on startup
helm install redis ./charts/redis
helm install mysql ./charts/mysql \
  --set mysql.rootPassword="$(openssl rand -base64 24)"

helm install backend ./charts/backend \
  --set secrets.JWT_SECRET_KEY="$(openssl rand -base64 32)" \
  --set secrets.JWT_REFRESH_KEY="$(openssl rand -base64 32)" \
  --set secrets.DB_PASSWORD="<the mysql root password>" \
  --set secrets.REDIS_PASSWORD=" "

helm install frontend ./charts/frontend
```

**No chart ships a credential.** `mysql.rootPassword` and the backend's four
`secrets.*` values are all empty by default. Each chart renders what you supply
into a Secret and reads it back through `secretKeyRef`, so nothing lands in a
pod spec — and rendering *fails* on an empty value rather than quietly
deploying with a blank root password or a blank JWT signing key. Set
`existingSecret` (or `mysql.existingSecret`) to manage the Secret yourself
instead.

Everything non-secret — hosts, ports, timeouts, pool sizes — lives in
`charts/backend/values.yaml` under `config`, so it can be overridden without
touching a template.

Both application charts expose a `nodeport.yaml` template for reaching the
services without an ingress controller.

---

## Configuration

**API** (`api/.env`):

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET_KEY` / `JWT_SECRET_KEY_EXPIRE_MINUTES_COUNT` | Access token signing and lifetime |
| `JWT_REFRESH_KEY` / `JWT_REFRESH_KEY_EXPIRE_HOURS_COUNT` | Refresh token signing and lifetime |
| `DB_*` | MySQL connection and pool sizing |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB_NUMBER` | Refresh token store |

**Web:**

| Variable | Purpose |
| --- | --- |
| `REACT_APP_BACKEND_URL` | API base URL. Defaults to `http://localhost:2000/api`. |

---

## API

Public:

| Method | Route |
| --- | --- |
| `POST` | `/user/register` |
| `POST` | `/user/login` |

Authenticated (bearer token):

| Method | Route |
| --- | --- |
| `POST` | `/user/logout`, `/user/:user_id/token/renew` |
| `GET` `POST` `PUT` | `/user/workout`, `/user/workout/note`, `/user/workout/current-day` |
| `GET` `POST` `DELETE` | `/user/quotes`, `/user/quotes/:quote_id` |

---

## Status

Built in 2024 and honest about its edges:

- **No CI.** Images are built and pushed by hand; the chart tags (`0.0.2`,
  `0.0.8`) are bumped the same way.
- **No tests.**
- **The Go module path still reads `fitness-app-backend-v2`** — changing it
  means touching every internal import, and nothing consumes this as a library.
- **MySQL runs as a plain Deployment** with no PersistentVolumeClaim, so data
  does not survive a pod restart. Fine for a demo cluster, not for anything you
  care about.
