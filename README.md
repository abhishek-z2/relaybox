# Relaybox

Relaybox is a webhook delivery and reliability platform built with Node.js, TypeScript, Express, Prisma, and PostgreSQL.

Applications submit events to Relaybox. Relaybox stores each event and creates a delivery record for every enabled endpoint belonging to the authenticated owner. The platform is being developed to support asynchronous delivery, retries, delivery history, dead-lettering, and manual replay.

**Current status:** M1 — Foundation and endpoint management; M2 — Event ingestion and fan-out.

## Tech Stack

- **Runtime:** Node.js
- **Language:** TypeScript
- **HTTP framework:** Express 5
- **ORM:** Prisma 7
- **Database:** PostgreSQL 16
- **Validation:** Zod
- **Testing:** Vitest and Supertest
- **Development environment:** Docker Compose

## Current Features

### Authentication and endpoint management

- API-key-based authentication.
- API keys are stored as SHA-256 hashes.
- Endpoint management is scoped to the authenticated owner.
- Endpoints can be enabled or disabled.
- Disabled endpoints do not receive deliveries for newly submitted events.

### Event ingestion and fan-out

- Submit events through `POST /api/events`.
- Validate incoming event data using Zod.
- Persist events and create delivery records in a single database transaction.
- Create deliveries only for enabled endpoints belonging to the event's owner.
- Support idempotency through the `Idempotency-Key` request header.
- Enforce idempotency with a database unique constraint on `(ownerId, idempotencyKey)`.
- List events using pagination.
- Retrieve an event along with its delivery records.

## API

All API routes require a valid API key unless stated otherwise.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/api/events` | Submit an event |
| `GET` | `/api/events` | List events with pagination |
| `GET` | `/api/events/:id` | Retrieve an event and its deliveries |
| | `/api/endpoints` | Endpoint management routes |

### Event submission

Example request:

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

Submitting the same idempotency key again for the same owner returns the original event rather than creating another event or additional deliveries.

### Event listing

```http
GET /api/events?page=1&limit=20
```

Pagination defaults to page `1` and limit `20`. The maximum page size is `100`.

## Getting Started

### Prerequisites

- Node.js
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

### 3. Start PostgreSQL

```bash
docker compose up -d
```

The development database is exposed on port `5433` on the host.

The Compose configuration uses the following development credentials:

- Database: `relaybox`
- User: `relaybox`
- Password: `relaybox_dev`

These credentials are for local development only.

### 4. Configure environment variables

Configure the required environment variables described in `src/config/env.ts` and `prisma7.config.ts`, including the PostgreSQL connection details.

### 5. Apply database migrations and bootstrap

Apply the Prisma migrations:

```bash
npx prisma migrate deploy
```

Run the bootstrap script:

```bash
npm run db:bootstrap
```

The bootstrap script provisions the initial owner and API key for development.

### 6. Start the development server

```bash
npm run dev
```

## Development Commands

| Command | Description |
|---|---|
| `npm run dev` | Start the development server with automatic restarts |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Start the compiled application |
| `npm run typecheck` | Run TypeScript type checking without emitting files |
| `npm test` | Run the test suite with Vitest |
| `npm run db:bootstrap` | Bootstrap the initial owner and API key |

## Testing

Run the complete test suite:

```bash
npm test
```

The tests cover authentication, endpoint ownership, event ingestion, transactional rollback, idempotency, pagination, and event ownership boundaries.

## Current Limitations

- **No delivery worker yet:** Events and delivery records are persisted, but webhook requests are not processed asynchronously yet.
- **Offset-based pagination:** Event listing uses page-based offset pagination. Concurrent insertions can shift results between page requests.
- **Separate pagination queries:** Event retrieval and total counting are separate database queries, so pagination metadata may briefly differ from the returned records during concurrent writes.
- **No delivery retry or replay processing yet:** These features are planned for later milestones.
- **Signing-secret encryption:** Endpoint signing secrets are stored as-is in the current MVP. Encryption at rest is not implemented.

## Project Direction

Relaybox is being developed incrementally through frozen milestones. The planned architecture uses PostgreSQL as both the application database and the delivery queue, with delivery records acting as jobs.

The intended delivery guarantee is **at-least-once**. Receivers should use the stable event ID to deduplicate events because the same event may be delivered more than once.

See the project plan for the complete architectural decisions and milestone requirements.
