# Delivery Claim Query Analysis

## 1. Objective

Investigate the execution plans of Relaybox's two PostgreSQL delivery-processing queries:

1. **Query A — Expired lease recovery:** Find exhausted deliveries whose leases have expired and transition them to `DEAD`.
2. **Query B — Delivery claiming:** Find eligible pending or retryable deliveries and transition them to `IN_FLIGHT`.

The goals were to:
- Understand how PostgreSQL uses the existing indexes.
- Identify expensive filtering and sorting operations.
- Experiment with alternative partial indexes.
- Investigate whether splitting the eligibility branches improves candidate selection.
- Preserve the correctness of concurrent worker processing using `FOR UPDATE SKIP LOCKED`.

This is a local synthetic-data investigation, not a production workload benchmark.

---

## 2. Benchmark Dataset

A separate script, `scripts/benchmark-deliveries.ts`, generates synthetic events and deliveries for query-plan analysis.

Total deliveries: **21,500**

| Category | Count | Description |
|---|---:|---|
| SUCCEEDED | 10,000 | Completed deliveries |
| DEAD | 5,000 | Permanently failed deliveries |
| DUE_PENDING | 2,000 | Pending deliveries eligible for processing |
| FUTURE_PENDING | 2,000 | Pending deliveries scheduled for the future |
| EXPIRED_RETRYABLE | 1,000 | Expired leases with retry budget remaining |
| EXPIRED_EXHAUSTED | 250 | Expired leases with exhausted retry budget |
| ACTIVE_EXHAUSTED | 250 | Active leases with exhausted retry budget |
| ACTIVE_IN_FLIGHT | 1,000 | Active leases with retry budget remaining |

The benchmark records use a dedicated event type, `benchmark.delivery_claim`, and carry a `benchmark` flag and `runId` in their event payloads.

### Deliberate timestamp distribution

The benchmark deliberately assigns older `createdAt` values to `ACTIVE_EXHAUSTED` deliveries than to `EXPIRED_EXHAUSTED` deliveries.

This creates a useful scenario for Query A:

- An index ordered by `createdAt` encounters older active leases first.
- Those deliveries cannot be recovered because their leases have not expired.
- Expired exhausted deliveries appear later in creation order.

This allows us to compare an index that filters lease expiry against one that primarily preserves creation order.

The dataset was populated using:

`runId: 16862c5c-9c10-472c-b8c7-73315b367f70`

PostgreSQL statistics were refreshed using:

```sql
ANALYZE "Delivery";
```

---

## 3. Existing Indexes

The original Delivery indexes were:

| Index | Definition | Purpose |
|---|---|---|
| `Delivery_pkey` | `(id)` | Primary-key lookup |
| `Delivery_status_nextAttemptAt_idx` | `(status, nextAttemptAt)` | Status and scheduled-at lookup |
| `Delivery_eventId_endpointId_key` | `(eventId, endpointId)` | Enforces event/endpoint uniqueness |

These three indexes were present before the experiments.

---

## 4. Query A — Recover Exhausted Expired Leases

### Query behavior

Select up to five deliveries satisfying:

```sql
WHERE "status" = 'IN_FLIGHT'
  AND "lockedUntil" <= NOW()
  AND "retryCount" >= 8
ORDER BY "createdAt" ASC
LIMIT 5
FOR UPDATE SKIP LOCKED
```

The production query updates the selected deliveries to `DEAD` and clears their lease and scheduling fields.

### 4.1 Baseline candidate-selection plan

A fresh read-only equivalent was captured using:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "claimCount"
FROM "Delivery"
WHERE "status" = 'IN_FLIGHT'
  AND "lockedUntil" <= NOW()
  AND "retryCount" >= 8
ORDER BY "createdAt" ASC
LIMIT 5;
```

Execution path:

```text
Limit
  -> Sort (top-N heapsort)
       -> Bitmap Heap Scan
            -> Bitmap Index Scan
```

Observed results:

| Metric | Result |
|---|---:|
| Rows found by index scan | 2,500 |
| Rows surviving heap filtering | 250 |
| Rows removed by filter | 2,250 |
| Heap blocks accessed | 530 |
| Estimated eligible rows | 37 |
| Actual eligible rows | 250 |
| Execution time | 0.932 ms |
| Planning time | 0.356 ms |
| Shared buffer hits | 533 |

### Observations

- PostgreSQL used `Delivery_status_nextAttemptAt_idx` to locate `IN_FLIGHT` deliveries.
- Only `status` was used as the index condition.
- `lockedUntil` and `retryCount` were evaluated during heap filtering.
- PostgreSQL retrieved 2,500 rows to find 250 eligible deliveries.
- A top-N heapsort selected the five oldest eligible deliveries.
- The planner underestimated the eligible row count by approximately 6.8 times.

The existing index helps locate deliveries by status but does not directly filter expired leases or exhausted retry counts.

### 4.2 Candidate index 1 — Filter by lease expiry

```sql
CREATE INDEX "Delivery_inflight_exhausted_lockedUntil_createdAt_idx"
ON "Delivery" ("lockedUntil", "createdAt")
WHERE "status" = 'IN_FLIGHT'
  AND "retryCount" >= 8;
```

This index:
- Includes only exhausted in-flight deliveries.
- Uses `lockedUntil` to filter expired leases during index scanning.
- Retrieves matching heap rows.
- Requires a separate sort by `createdAt`.

Observed execution structure:

```text
Bitmap Index Scan
  -> Bitmap Heap Scan
       -> Sort
```

In the tested mixed benchmark distribution:
- The bitmap index scan used `lockedUntil <= NOW()`.
- Approximately 245 eligible rows were initially found.
- The planner estimated 37 rows.
- The sort operated on a relatively small result set, using approximately 47–49 KB.
- Heap blocks accessed were approximately 204.
- Execution times across individual runs were approximately 0.831–2.634 ms.

The actual number of eligible rows decreased across successive executions because the experimental query was an `UPDATE` and modified five rows each time.

**Observation:** Filtering expired leases at the index stage reduces the number of heap rows requiring examination, but the query still needs sorting.

### 4.3 Candidate index 2 — Preserve creation order

```sql
CREATE INDEX "Delivery_inflight_exhausted_createdAt_idx"
ON "Delivery" ("createdAt")
WHERE "status" = 'IN_FLIGHT'
  AND "retryCount" >= 8;
```

This index:
- Includes only exhausted in-flight deliveries.
- Provides rows in `createdAt` order.
- Avoids an explicit sort.
- Evaluates lease expiry as a residual filter.

In the benchmark, the index scan encountered 250 older active exhausted deliveries before finding expired exhausted deliveries.

Observed execution time was approximately 2.781 ms in the recorded run, with 326 shared buffer hits.

**Observation:** Avoiding a sort does not necessarily make an index better. An ordered scan can still examine many rows that fail the remaining eligibility condition.

### 4.4 Query A conclusion

The two candidates optimize different things:

| Candidate | Advantage | Trade-off |
|---|---|---|
| `lockedUntil, createdAt` | Filters expired leases early | Requires sorting |
| `createdAt` | Preserves creation order | May scan past active leases |

Candidate 1 was more suitable for the deliberately constructed benchmark distribution.

However, the measurements came from individual local executions and do not establish a universal performance advantage.

Neither experimental index was retained.

---

## 5. Query B — Claim Eligible Deliveries

### Query behavior

Select up to five eligible deliveries from two branches.

**Pending branch:**

```sql
"status" = 'PENDING'
AND (
  "nextAttemptAt" IS NULL
  OR "nextAttemptAt" <= NOW()
)
```

**Expired retryable branch:**

```sql
"status" = 'IN_FLIGHT'
AND "lockedUntil" <= NOW()
AND "retryCount" < 8
```

The production query orders candidates by `createdAt`, locks them with `FOR UPDATE SKIP LOCKED`, and updates them to `IN_FLIGHT`.

### 5.1 Baseline candidate-selection plan

A fresh read-only equivalent was captured:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT
  "id",
  "status",
  "claimCount",
  "createdAt"
FROM "Delivery"
WHERE
  (
    "status" = 'PENDING'
    AND (
      "nextAttemptAt" IS NULL
      OR "nextAttemptAt" <= NOW()
    )
  )
  OR
  (
    "status" = 'IN_FLIGHT'
    AND "lockedUntil" <= NOW()
    AND "retryCount" < 8
  )
ORDER BY "createdAt" ASC
LIMIT 5;
```

Execution path:

```text
Limit
  -> Sort (top-N heapsort)
       -> Bitmap Heap Scan
            -> BitmapOr
                 -> Bitmap Index Scan (PENDING, nextAttemptAt IS NULL)
                 -> Bitmap Index Scan (PENDING, nextAttemptAt <= NOW())
                 -> Bitmap Index Scan (IN_FLIGHT)
```

Observed results:

| Metric | Result |
|---|---:|
| PENDING with nextAttemptAt IS NULL | 0 |
| PENDING with nextAttemptAt <= NOW() | 2,000 |
| IN_FLIGHT rows found by status | 2,500 |
| Rows surviving eligibility filtering | 3,000 |
| Rows removed by filter | 1,500 |
| Heap blocks accessed | 535 |
| Estimated eligible rows | 3,419 |
| Actual eligible rows | 3,000 |
| Reported execution time | 2.200 ms |
| Planning time | 0.147 ms |
| Shared buffer hits | 543 |

Note: The captured output reports an execution time of 2.200 ms, while the top plan node reports an actual end time of approximately 2.348 ms. These values are internally inconsistent in the supplied capture. The exact execution-time figure should therefore not be treated as authoritative.

### Observations

- PostgreSQL used the existing composite index for both PENDING conditions.
- The two PENDING index scans used both `status` and `nextAttemptAt` in their index conditions.
- The IN_FLIGHT branch used only `status` as its index condition.
- `lockedUntil` and `retryCount` remained heap filters for the IN_FLIGHT branch.
- PostgreSQL combined the bitmap scans with `BitmapOr`.
- The bitmap result was not ordered by `createdAt`, so PostgreSQL performed a top-N heapsort.

The planner's row estimate was reasonably close to the actual number of eligible rows.

---

## 6. Query B — Isolated Branch Experiments

We investigated the two branches separately to understand how the existing composite index behaved.

### 6.1 PENDING branch with the original OR condition

```sql
SELECT "id", "createdAt"
FROM "Delivery"
WHERE "status" = 'PENDING'
  AND (
    "nextAttemptAt" IS NULL
    OR "nextAttemptAt" <= NOW()
  )
ORDER BY "createdAt" ASC
LIMIT 5;
```

Observed:
- The existing index was used.
- The index condition used only `status`.
- Approximately 4,000 rows were retrieved.
- Approximately 3,996 survived heap filtering in the earlier experiment.
- A top-N sort was required.

### 6.2 PENDING branch with IS NULL isolated

```sql
SELECT "id", "createdAt"
FROM "Delivery"
WHERE "status" = 'PENDING'
  AND "nextAttemptAt" IS NULL
ORDER BY "createdAt" ASC
LIMIT 5;
```

Observed:
- Both `status` and `nextAttemptAt IS NULL` were used as index conditions.
- No matching rows existed in that earlier dataset.
- No heap blocks were accessed.

### 6.3 PENDING branch with the range condition isolated

```sql
SELECT "id", "createdAt"
FROM "Delivery"
WHERE "status" = 'PENDING'
  AND "nextAttemptAt" <= NOW()
ORDER BY "createdAt" ASC
LIMIT 5;
```

Observed:
- Both columns were used in the index condition.
- Approximately 4,000 matching rows were found.
- A top-N sort was still required.
- One execution took 126.346 ms, which was treated as an outlier rather than evidence of inherently poor index performance.

**Finding:** The existing composite B-tree index can use the second column for equality/range conditions when the predicate is expressed without the original OR combination.

### 6.4 IN_FLIGHT branch in isolation

```sql
SELECT "id", "createdAt"
FROM "Delivery"
WHERE "status" = 'IN_FLIGHT'
  AND "lockedUntil" <= NOW()
  AND "retryCount" < 8
ORDER BY "createdAt" ASC
LIMIT 5;
```

Observed in the earlier experiment:
- The original index used only `status`.
- Approximately 2,505 rows were found by the index.
- Approximately 2,004 survived eligibility filtering.
- 475 rows were rejected by the filter.
- Approximately 531 heap blocks were accessed.
- A top-N sort was required.

This highlighted the opportunity for a partial index that excludes exhausted deliveries.

---

## 7. Query B — Partial Index Experiments

### 7.1 IN_FLIGHT retryable partial index

```sql
CREATE INDEX "Delivery_inflight_retryable_createdAt_idx"
ON "Delivery" ("createdAt")
WHERE "status" = 'IN_FLIGHT'
  AND "retryCount" < 8;
```

This index:
- Excludes exhausted deliveries.
- Preserves `createdAt` ordering.
- Still evaluates `lockedUntil` as a residual filter.

In the isolated IN_FLIGHT experiment, PostgreSQL used an ordered index scan without a separate sort.

Observed:
- Five rows returned.
- Shared buffers: one hit and two reads.
- Execution time: approximately 0.702 ms.

### 7.2 Combined OR query with the IN_FLIGHT partial index

The combined read-only query used:
- The original composite index for the PENDING branch.
- The new partial index for the IN_FLIGHT branch.

However, PostgreSQL combined the results using `BitmapOr`.

The bitmap operation lost the ordering provided by the partial index, so a global sort was still necessary.

One observed execution took 66.505 ms. This was a single noisy run and was not treated as a reliable performance comparison.

---

## 8. Query B — UNION ALL Experiment

We also investigated splitting the two eligibility branches into separate ordered queries.

The experimental read-only candidate selection was:

```sql
SELECT *
FROM (
  (
    SELECT "id", "status", "claimCount", "createdAt"
    FROM "Delivery"
    WHERE "status" = 'PENDING'
      AND (
        "nextAttemptAt" IS NULL
        OR "nextAttemptAt" <= NOW()
      )
    ORDER BY "createdAt" ASC
    LIMIT 5
  )
  UNION ALL
  (
    SELECT "id", "status", "claimCount", "createdAt"
    FROM "Delivery"
    WHERE "status" = 'IN_FLIGHT'
      AND "lockedUntil" <= NOW()
      AND "retryCount" < 8
    ORDER BY "createdAt" ASC
    LIMIT 5
  )
) AS candidates
ORDER BY "createdAt" ASC
LIMIT 5;
```

### Why limiting each branch to five is sufficient for read-only candidate selection

The global five oldest eligible rows must belong to the five oldest eligible rows of one of the two branches.

Therefore, taking the oldest five from each branch gives a sufficient candidate set for the final global top-five selection.

### First experiment

With only the IN_FLIGHT partial index:
- The IN_FLIGHT branch used an ordered index scan.
- The PENDING branch still used a bitmap heap scan and top-N sort.
- PostgreSQL combined the branch results using `Merge Append`.
- Observed execution time: approximately 7.711 ms.

### Second experiment

We created another partial index:

```sql
CREATE INDEX "Delivery_pending_createdAt_idx"
ON "Delivery" ("createdAt")
WHERE "status" = 'PENDING';
```

With both partial indexes:
- The PENDING branch used an ordered index scan.
- The IN_FLIGHT branch used an ordered index scan.
- PostgreSQL combined the results using `Merge Append`.
- No separate global sort was required.
- Buffers: four hits and two reads.
- Observed execution time: approximately 0.207 ms.

This was a promising result for read-only candidate selection.

### Important correctness limitation

The experimental UNION ALL query was read-only.

It did not include the production query's `FOR UPDATE SKIP LOCKED` locking behavior.

We did not establish that a split-branch locking implementation would:
- Correctly skip rows locked by other workers.
- Continue finding enough candidates when some rows are locked.
- Preserve the global ordering and batch-size guarantees under concurrent workers.

Therefore, the read-only experiment is not sufficient justification for replacing the production query.

---

## 9. Final Index Decision

The experimental partial indexes were dropped.

The final Delivery index inventory was verified:

```text
Delivery_eventId_endpointId_key
Delivery_pkey
Delivery_status_nextAttemptAt_idx
```

Only the three original indexes remain.

### Why the experimental indexes were not retained

The experiments showed promising improvements for particular read-only query shapes.

However:
- The combined production query has different requirements.
- The production query performs row locking and updates.
- We did not validate the split-branch approach under concurrent worker contention.
- Additional indexes introduce maintenance overhead, especially on frequently updated Delivery rows.
- Individual local execution times are not sufficient evidence for a production index decision.

**Final decision:** Retain the original indexes and leave the production query implementation unchanged.

This is a deliberate decision based on the evidence available, not a claim that the original indexes are optimal for every workload.

---

## 10. Production Query Correctness

The production implementation remains in `src/worker/claim.ts`.

Both query paths retain:

```sql
ORDER BY "createdAt" ASC
LIMIT ...
FOR UPDATE SKIP LOCKED
```

They also retain their atomic UPDATE operations.

The important concurrency guarantees remain intact:

- `FOR UPDATE` locks selected delivery rows.
- `SKIP LOCKED` allows workers to skip rows already locked by another transaction.
- Candidate selection and state transition occur within the same SQL statement.
- Fencing through `claimCount` remains part of the delivery lifecycle.

The experimental read-only queries did not replace these production queries.

---

## 11. Limitations

This investigation has several limitations:

1. The dataset is synthetic and deliberately constructed.
2. Execution times were collected from individual local runs.
3. Cache state and other system activity can affect timings.
4. Some experiments used UPDATE statements and therefore modified the benchmark dataset between executions.
5. The read-only UNION ALL experiment did not validate concurrent row-locking behavior.
6. The experiments did not establish a production workload distribution or long-term index maintenance cost.
7. No claim is made that the measured execution times represent production performance.

The benchmark script can be used to recreate the synthetic dataset for future investigation.

---

## 12. Final Conclusions

The investigation established the following:

- The original composite index helps PostgreSQL locate deliveries by status and scheduled retry time.
- Additional eligibility conditions involving `lockedUntil` and `retryCount` can require heap filtering.
- OR conditions influence how PostgreSQL combines index scans.
- A partial index can reduce the candidate set for a specific query branch.
- Preserving ordering through an index does not automatically make that index faster; residual filtering can still require substantial scanning.
- Splitting eligibility branches with UNION ALL can improve read-only candidate selection, but locking correctness must be independently established before applying it to production.
- The original three indexes were retained because the experimental alternatives were not sufficiently validated against the actual concurrent workload.

**Final outcome:** Query plans were inspected, index alternatives were evaluated, the experimental indexes were removed, and the production locking implementation was preserved.

Future work may revisit:
- Repeated controlled benchmarks.
- More representative production-like data distributions.
- Concurrent worker tests for alternative candidate-selection strategies.
- Index maintenance and write-amplification measurements.
- Further query optimization based on observed production workload statistics.
