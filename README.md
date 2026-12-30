# Relaybox

**A webhook delivery and reliability platform built with Node.js, TypeScript, Express, PostgreSQL, and React.**

Relaybox lets applications submit events to a workspace and delivers those events to its configured webhook endpoints. It handles asynchronous delivery, retries, delivery history, dead-lettering, and manual replay.

The platform is designed around **at-least-once delivery**, with PostgreSQL serving as both the application database and the delivery queue.

## Features

### Event ingestion

- Submit events through `POST /api/events` using an API key.
- Validate incoming event data with Zod.
- Persist events and create delivery records for enabled endpoints in a single database transaction.
- Support idempotency through the `Idempotency-Key` request header.
- Enforce idempotency with a database unique constraint on `(ownerId, idempotencyKey)`.

### Authentication and workspaces

- Session-based dashboard authentication using Better Auth.
- Workspace isolation through owner-scoped membership.
- Workspace roles with owner-level permissions.
- API keys for programmatic event ingestion.
- API keys are stored as SHA-256 hashes, never as plaintext.
- API key creation and revocation through the dashboard API.
- Newly generated API keys are returned only once.

### Webhook delivery

- Asynchronous delivery through background workers.
- PostgreSQL-based job claiming using `FOR UPDATE SKIP LOCKED`.
- Lease-based delivery processing and recovery of expired leases.
- Configurable retry limits and exponential backoff.
- Dead-lettering for deliveries that exhaust their retry opportunities.
- Manual replay of dead deliveries.
- Delivery attempt history for inspecting individual attempts.
- HMAC-based webhook signatures.

### Security

- Workspace-scoped access to dashboard resources.
- Endpoint ownership validation.
- SSRF protection for configured webhook URLs.
- DNS resolution and IP validation to prevent requests to restricted addresses.
- Redirect rejection during webhook delivery.
- Endpoint signing secrets are returned when an endpoint is created.

### Dashboard

- React and TypeScript dashboard.
- Workspace-aware authentication and navigation.
- Overview of event and delivery activity.
- Event and delivery inspection.
- Delivery attempt history and manual replay.
- Endpoint management.
- API key creation, listing, and revocation.

## Architecture

Relaybox uses PostgreSQL as the source of truth for both application data and delivery jobs. There is no separate job queue table.

When an event is submitted:

1. Relaybox authenticates the API key and identifies its workspace.
2. The event is validated and persisted.
3. A delivery record is created for every enabled endpoint in that workspace.
4. A background worker claims pending deliveries using PostgreSQL row-level locking.
5. The worker sends the event to the configured endpoint.
6. The delivery is marked successful or scheduled for another attempt.
7. Deliveries that exhaust their retry opportunities become dead-lettered and can be manually replayed.

Delivery claiming uses `FOR UPDATE SKIP LOCKED` to allow multiple workers to process deliveries concurrently without claiming the same available job.

The system uses leases and a claim-generation counter to protect against stale workers updating deliveries after their claims have expired.

## Tech Stack

| Area | Technologies |
|---|---|
| Runtime | Node.js |
| Backend | TypeScript, Express 5 |
| ORM | Prisma 7 |
| Database | PostgreSQL 16 |
| Cache / Supporting infrastructure | Redis |
| Validation | Zod |
| Authentication | Better Auth |
| Frontend | React, TypeScript |
| Routing | React Router |
| Data fetching | TanStack Query |
| Styling | Tailwind CSS |
| Testing | Vitest, Supertest |
| Development | Docker Compose |

## API

### Authentication model

Relaybox uses two authentication mechanisms:

- **Dashboard APIs:** Better Auth session cookies and the `X-Workspace-Id` header. The authenticated user must belong to the requested workspace.
- **Event ingestion:** API key authentication through the `Authorization: Bearer` header.

Event ingestion does not require a workspace header. The API key identifies the workspace.

### Main endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/api/events` | Submit an event |
| `GET` | `/api/events` | List workspace events |
| `GET` | `/api/events/:id` | Retrieve an event and its deliveries |
| `GET` | `/api/endpoints` | List endpoints |
| `POST` | `/api/endpoints` | Create an endpoint |
| `PATCH` | `/api/endpoints/:id` | Enable/Disable an endpoint |
| `DELETE` | `/api/endpoints/:id` | Delete an endpoint |
| `GET` | `/api/deliveries` | List deliveries |
| `GET` | `/api/deliveries/:id` | Retrieve delivery details |
| `POST` | `/api/deliveries/:id/replay` | Replay a dead delivery |
| `GET` | `/api/dashboard/overview` | Retrieve dashboard metrics |
| `GET` | `/api/api-keys` | List workspace API keys |
| `POST` | `/api/api-keys` | Create an API key |
| `DELETE` | `/api/api-keys/:id` | Revoke an API key |

Dashboard endpoints require an authenticated session and a valid workspace context. API key management is restricted according to workspace role.

### Event submission

```http
POST /api/events
Content-Type: application/json
Idempotency-Key: order-123
Authorization: Bearer YOUR_API_KEY
```

```json
{
  "eventType": "order.created",
  "payload": {
    "orderId": "ord_123",
    "amount": 499
  }
}
```

A successful new submission returns `202 Accepted` with the event ID.

Submitting the same idempotency key again for the same workspace returns the original event rather than creating duplicate events or deliveries.

### Webhook signatures

Webhook requests include the following headers:

```http
Relaybox-Event-Id: <event-id>
Relaybox-Timestamp: <unix-timestamp>
Relaybox-Signature: <signature>
```

The signature is generated using HMAC and the endpoint's signing secret. Receivers can use these headers to verify the authenticity and integrity of incoming webhook requests.

## Getting Started

### Prerequisites

- Node.js 22+
- npm
- Docker and Docker Compose

### 1. Clone the repository

```bash
git clone https://github.com/abhishek-z2/relaybox.git
cd relaybox
```

### 2. Install dependencies

```bash
npm install
```

Install the dashboard dependencies:

```bash
cd dashboard
npm install
cd ..
```

### 3. Start infrastructure

```bash
docker compose up -d
```

The development database is exposed on port `5433` on the host.

The local Compose configuration provides PostgreSQL and Redis.

Development database credentials:

- Database: `relaybox`
- User: `relaybox`
- Password: `relaybox_dev`

These credentials are intended for local development only.

### 4. Configure environment variables

Configure the required environment variables using the configuration definitions in `src/config/env.ts` and `prisma7.config.ts`.

You will need to configure the PostgreSQL connection, Redis connection, and authentication-related settings required by the application.

Do not commit production secrets or environment files.

### 5. Apply database migrations

```bash
npx prisma migrate deploy
```

Run the database bootstrap script if required by the local development setup:

```bash
npm run db:bootstrap
```

### 6. Start the backend

```bash
npm run dev
```

### 7. Start the dashboard

In a separate terminal:

```bash
cd dashboard
npm run dev
```

The dashboard uses the Vite development proxy to communicate with the backend.

## Development Commands

### Backend

| Command | Description |
|---|---|
| `npm run dev` | Start the backend development server |
| `npm run worker` | Start the delivery worker |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Start the compiled application |
| `npm run typecheck` | Run TypeScript type checking |
| `npm test` | Run the test suite |
| `npm run db:bootstrap` | Run the database bootstrap script |

### Dashboard

Run these commands from the `dashboard/` directory.

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the dashboard |
| `npm run lint` | Run ESLint |

## Reliability and Delivery Guarantees

Relaybox provides **at-least-once delivery**, not exactly-once delivery.

A webhook request can reach its receiver successfully even if Relaybox fails to record the successful response. In such cases, the delivery may be attempted again.

Receivers should therefore use the stable event ID to deduplicate events and make their handlers idempotent.

The delivery system uses:

- PostgreSQL row-level locking for concurrent job claiming.
- Leases for tracking active delivery ownership.
- Claim-generation fencing to prevent stale workers from completing deliveries.
- Retry limits and backoff for transient failures.
- Dead-lettering for exhausted deliveries.
- Manual replay for recovering dead deliveries.

## Current Limitations

- Endpoint signing secrets are currently stored as-is. Encryption at rest has not yet been implemented.
- Delivery is at-least-once, so duplicate webhook requests are possible.
- Event listing uses offset-based pagination.
- The system is still evolving, and deployment and operational hardening are ongoing.

## Project Direction

Relaybox is developed through incremental, frozen milestones, with an emphasis on understanding and implementing the underlying backend engineering concepts.

The project explores:

- Transactional event ingestion and fan-out.
- Multi-tenant authentication and authorization.
- Concurrent job processing with PostgreSQL.
- Lease-based distributed coordination.
- Retry mechanisms and failure recovery.
- Webhook signing and SSRF protection.
- Observability and operational tooling.

