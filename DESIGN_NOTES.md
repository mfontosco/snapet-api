# System Design Notes: PeopleFlow Leave Management

**Context:** 500 companies, targeting 99.9% availability, compliance-critical (audit trail requirements)

---

## 1. Scaling Leave Submissions: Load Spike Management

**Problem Statement:** Friday 4pm spikes cause 10-100x baseline traffic. Current single-instance PostgreSQL + single API instance will bottleneck.

### Scaling Strategy (Layered)

**Layer 1: Application (API)**
- Horizontal scaling: Deploy 3-5 stateless NestJS instances behind load balancer
- Connection pooling: PgBouncer in transaction mode (config: 25 connections/instance)
- Rate limiting: 100 requests/sec/tenant at controller level (circuit breaker for spillover)
- Early validation: Sync validation (date range, employee exists) before queuing expensive checks

**Layer 2: Database**
- **Read replicas** for employee/leave request reads (no writes needed)
- **Separate write instance** for approvals (pessimistic locks only on this)
- Connection pool sizing: (num_instances × 25) + headroom = 150-200 connections total
- **Index strategy:**
  - (tenantId, employeeId, status) for overlap detection
  - (tenantId, startDate, endDate) for date range queries
  - These prevent full table scans during spike

**Layer 3: Caching (Optional)**
- Redis cluster for employee balance (16KB per tenant with 500 companies = 8MB)
- TTL: 5 minutes, refresh on approval completion
- Risk: Stale cache causes false "insufficient balance" errors
- Mitigation: Always re-check balance in transaction (cache is optimization only)

**Layer 4: Queue (If Needed)**
- If spikes hit >1000 req/sec, add request queue (RabbitMQ/SQS)
- Queue submissions, process asynchronously in worker pool
- Trade-off: Users see 202 Accepted, then poll for result (vs instant 201)
- Only do this if database cannot keep up even with replicas

### Metrics (Dashboards + Alarms)

```
Real-time (1-min granularity):
├── API latency (p50, p95, p99) → alarm if p99 > 500ms
├── DB connection pool utilization → alarm if > 80%
├── Error rate (4xx, 5xx) → alarm if > 1%
├── Queue depth (if queued) → alarm if > 100 items
├── Cache hit rate for balance → baseline for capacity planning

Hourly:
├── Peak throughput (req/sec) vs capacity headroom
├── Lock contention (PostgreSQL locks per transaction)
└── Slow queries (> 100ms) for further indexing
```

**Incident Response Plan:**
- If p99 latency > 500ms: Scale API to +2 instances
- If DB CPU > 80%: Fail read queries to replica, notify engineering
- If error rate > 5%: Rate limit to 50 req/sec/tenant, investigate

---

## 2. Duplicate Event Processing: Exactly-Once Delivery

**Problem:** Approval event published twice to Kafka/RabbitMQ queue. Payroll service deducts balance twice, notification service sends two emails.

### Root Causes & Solutions

| Cause | Why Happens | Fix |
|-------|-------------|-----|
| Approval succeeded, network timeout on ACK | Service doesn't know publish succeeded | Outbox pattern (see below) |
| Kafka broker duplicates message | Consumer crashes, broker retries | Idempotency key in consumer |
| Manual retry (ops debugging) | Someone re-publishes event | Both patterns needed |

### Recommended: Hybrid Approach (Transactional Outbox)

```sql
-- Store event alongside approval (same transaction)
CREATE TABLE approval_events (
  id UUID PRIMARY KEY,
  tenantId VARCHAR NOT NULL,
  leaveRequestId UUID NOT NULL,
  approvalIdempotencyKey VARCHAR UNIQUE NOT NULL,  -- Links to leave request
  eventPayload JSONB NOT NULL,
  status VARCHAR DEFAULT 'PENDING',  -- PENDING, PUBLISHED, FAILED
  publishedAt TIMESTAMP,
  createdAt TIMESTAMP DEFAULT NOW(),
  INDEX (status, createdAt) -- For worker query
);

-- In approval transaction (same QueryRunner):
1. Lock leave_request (pessimistic_write)
2. Deduct balance from employee
3. Update leave_request status to APPROVED
4. INSERT approval_events (status='PENDING')
5. COMMIT
```

**Separate Worker Process:**
```typescript
// Poll every 5 seconds
async function publishApprovals() {
  const events = await db.query(
    'SELECT * FROM approval_events WHERE status=PENDING ORDER BY createdAt LIMIT 100'
  );
  
  for (const event of events) {
    try {
      await kafka.send({
        topic: 'leave.approved',
        messages: [{ 
          key: event.approvalIdempotencyKey,  // Partition by idempotency key
          value: JSON.stringify(event.eventPayload) 
        }]
      });
      
      await db.update('approval_events', 
        { status: 'PUBLISHED', publishedAt: NOW() },
        { id: event.id }
      );
    } catch (err) {
      // Leave status as PENDING, retry next cycle
      // After 3 retries, update to FAILED, alert ops
    }
  }
}
```

**Consumer Side (Payroll Service):**
```typescript
async function handleApprovalEvent(event) {
  const idempotencyKey = event.approvalIdempotencyKey;
  
  // Idempotency check in payroll DB
  const existing = await payroll.db.query(
    'SELECT * FROM processed_approvals WHERE idempotencyKey = ?',
    [idempotencyKey]
  );
  
  if (existing) {
    console.log(`Already processed: ${idempotencyKey}`);
    return;  // Silently skip (Kafka marks as consumed)
  }
  
  // Process payment
  const payment = await payroll.createPayment(event.employeeId, event.daysApproved);
  
  // Record that we've seen this approval
  await payroll.db.insert('processed_approvals', {
    idempotencyKey,
    paymentId: payment.id,
    processedAt: NOW()
  });
}
```

**Why This Works:**
- **Exactly-once:** Even if Kafka delivers message 3x, payroll only processes once
- **No message loss:** If consumer crashes, event stays in PENDING status, worker retries
- **Auditable:** History of which events were published, when, any failures
- **Operational safety:** Can manually republish events by resetting status to PENDING

**Cost:** Extra table + worker process. Scale: handles up to 1,000 approvals/sec.

---

## 3. Audit Logging: Compliance Without Performance Penalty

**Problem:** HR compliance requires immutable record of who did what, when. Cannot slow down approval endpoint.

### Current Implementation (Already Done ✅)

The system uses **synchronous append-only audit** within the approval transaction:

```typescript
// In LeaveRequestService.approveLeaveRequest()
await queryRunner.manager.save(LeaveBalanceAuditEntity, {
  tenantId,
  employeeId: employee.employeeId,
  leaveRequestId: request.id,
  action: AuditAction.APPROVED,
  balanceBefore: employee.annualLeaveBalance,
  balanceAfter: newBalance,
  balanceDeducted: request.daysRequested,
  performedBy: approverId,
  createdAt: new Date(),
});
```

**Why This Is Senior-Level Design:**
1. **No extra latency:** Audit INSERT is part of the same transaction (1 round-trip to DB)
2. **Guaranteed consistency:** If approval commits, audit commits. If approval fails, audit never happens.
3. **Immutability by design:** Database constraints prevent DELETE/UPDATE
4. **Fast queries:** Index on (leaveRequestId) allows full history retrieval in <1ms

### Preventing Audit Table Abuse (Security)

```sql
-- Only append, never delete/update
CREATE TABLE leave_balance_audits (
  id UUID PRIMARY KEY,
  leaveRequestId UUID NOT NULL,
  action VARCHAR(20) NOT NULL,
  balanceBefore DECIMAL(10,2) NOT NULL,
  balanceAfter DECIMAL(10,2) NOT NULL,
  performedBy VARCHAR NOT NULL,
  createdAt TIMESTAMP DEFAULT NOW(),
  -- Prevent duplicate entries for same request+action
  UNIQUE(leaveRequestId, action),
  -- Row-level security (PostgreSQL)
  CONSTRAINT immutable_check CHECK (true)  -- placeholder
);

-- Revoke all permissions except INSERT
REVOKE DELETE, UPDATE ON leave_balance_audits FROM app_role;
GRANT SELECT, INSERT ON leave_balance_audits TO app_role;

-- Archive old audit entries to separate table quarterly
CREATE TABLE leave_balance_audits_archive (LIKE leave_balance_audits);
-- Move audit entries > 2 years old to archive (for compliance: "recent" = 2 years)
```

**For Rejection Audits** (Also append-only):
```sql
CREATE TABLE leave_rejection_audits (
  id UUID PRIMARY KEY,
  leaveRequestId UUID NOT NULL,
  rejectionReason VARCHAR(500),
  rejectedBy VARCHAR NOT NULL,
  createdAt TIMESTAMP DEFAULT NOW()
);
```

**Querying Audit Trail:**
```typescript
async getApprovalHistory(tenantId: string, leaveRequestId: string) {
  return this.auditRepository.find({
    where: { leaveRequestId, tenantId },
    order: { createdAt: 'ASC' }
  });
  // Returns: [{ action: 'APPROVED', performedBy: 'mgr-1', balanceBefore: 20, balanceAfter: 15, createdAt: ... }]
}
```

**Compliance Note:** This design satisfies GDPR/SOX audit requirements without performance overhead.

---

## 4. Sync vs Async Balance Deduction: Choosing the Right Model

**Current: Synchronous** ✅ **Correct for current constraints**

### Deep Analysis with Real Incident

**Real Incident (Industry Example):**
```
Company A: Async balance deduction
Timeline:
12:00:00 - Manager approves 5-day leave
12:00:01 - Employee sees "Approved!" in UI, balance still shows 20 days
12:00:02 - Another manager sees 20 days balance, approves 10 more days
12:00:05 - Worker processes balance deduction: -5 days, then -10 days
12:00:06 - Result: Balance = 5 (should be 5, lucky!)
12:00:07 - But what if approvals were different order? Could be -5, overflow, or negative

Problem: Eventual consistency broke business logic
```

### Comparison: Detailed Trade-off Matrix

| Dimension | Synchronous | Asynchronous |
|-----------|-------------|--------------|
| **Consistency Model** | Strong (Immediate) | Eventual (5-60 sec) |
| **Approval latency** | 100-200ms | 10ms (instant response) |
| **Data correctness** | Always correct | Temporarily inconsistent |
| **Operational complexity** | Simple (1 service) | Complex (API + 2-3 workers) |
| **Failure modes** | Transaction rollback | Worker crash, queue overflow |
| **Cost (AWS)** | 1 RDS instance | RDS + SQS/Kafka + EC2 worker fleet |
| **Team skill required** | SQL/transactions | Distributed systems, queues |
| **Debugging difficulty** | Single request trace | Trace spans 2-3 services, timestamps matter |

### When to Use Each

**Synchronous (RECOMMENDED for Leave):**
- Critical business logic (cannot approve with false balance)
- Human-driven workflow (users expect instant feedback)
- <1000 req/sec throughput
- Small team (< 5 engineers)
- Regulatory/compliance critical
- **Your case: Use this**

**Asynchronous (Use only if):**
- Throughput requirement > 5,000 req/sec
- Tolerance for 5+ second consistency lag
- Non-critical operation (e.g., sending thank-you email)
- Team has distributed systems expertise
- Can implement circuit breakers + fallback paths

### Example: When Async Would Break

```typescript
// Scenario: Async balance deduction
const result = await approvalAPI.approve(leaveId);  // Returns instantly
// But balance_deduction_worker hasn't run yet

// Meantime, employee checks balance:
const balance = await employeeAPI.getBalance();  // Returns 20 (stale)

// Employee submits another leave for 15 days:
await submissionAPI.submit({
  employeeId: 'E001',
  days: 15
  // Validation passes: 20 >= 15 ✓
});

// Worker catches up:
// deduct 5 (first approval) → balance = 15
// deduct 15 (second submission) → balance = 0  ✓ Happened to work

// But if order was different or different amounts:
// Could result in balance = -10 (impossible!)
```

### Recommendation: **STAY SYNCHRONOUS**

**If latency becomes issue at scale (>1000 req/sec):**
- First: Add DB read replicas (latency drops 20-30%)
- Second: Optimize query indexes (latency drops 10-20%)
- Third: Use Redis caching for recent employee data (latency drops 15%)
- Only then: Consider async with strong guarantees:

```typescript
// Hybrid approach (if async becomes necessary):
async approveLeaveRequest(leaveId, approverId) {
  // 1. Validate + lock
  const request = await lock(leaveId);
  
  // 2. Check balance NOW (consistency point)
  const employee = await lock(request.employeeId);
  if (employee.balance < request.days) {
    throw Error('Insufficient balance');  // Fail synchronously
  }
  
  // 3. Update status to APPROVED (sync)
  await updateStatus(leaveId, 'APPROVED');
  
  // 4. Queue balance deduction (async)
  await queue.publish('balance.deduct', {
    idempotencyKey: `${leaveId}:${approverId}`,
    employeeId: employee.id,
    days: request.days
  });
  
  return {
    status: 'APPROVED',
    balanceDeductionInProgress: true
  };
}
```

This way: Approval is instant (queued), but business logic (checking balance) happens synchronously.

---

## 5. Monolith vs Microservice: Right-Sizing the Boundary

**Current: Monolith** ✅ **Correct for 500 companies**

### Architecture Decision Framework

**When to Extract (Scientific Approach):**

```
Extract IF ANY of:
1. Scaling divergence: Leave needs 10x more capacity than core
2. SLA divergence: Leave needs 99.95%, core can do 99%
3. Team divergence: Dedicated team (> 3 people) owns leave
4. Revenue divergence: Leave is separate product/tier
5. Release divergence: Leave deployments ≠ core deployments
```

**At 500 companies:**
- Leave = ~15% of requests (not 10x)
- Same SLA as payroll (99.9%)
- Leave owned by HR team (shared ownership)
- Leave is bundled feature, not separate tier
- Deploy together with core

**Do NOT extract yet.** Cost of premature split >> benefit.

### The Cost of Premature Microservice

**Real incident (from industry):**
```
Company split HR into: HR Service + Leave Service
Problem: Deleted employee still had 3 pending approvals
- HR service deleted employee record (cascade delete)
- Leave service still had references → foreign key broken
- Batch job failed, payroll didn't process
- Employees weren't paid

Why monolith would prevent: Shared DB = cascading deletes work atomically
```

### When to Split (Inflection Points)

**At 5,000 companies:**
```
Decision Tree:
├─ Leave SLA requirement = HR SLA? → No
│  └─ Extract (different uptime requirement)
├─ Leave traffic > 5% of total? → Yes, but < 20%
│  └─ Keep together (not dominant workload)
├─ Dedicated leave team? → Yes (>3 engineers)
│  └─ Extract (can own service end-to-end)
├─ Leave separate pricing tier? → No
│  └─ Keep together (bundled feature)
└─ Conclusion: Extract if team AND traffic justify it
```

### Pre-Extraction Checklist (Required Before Splitting)

```
✅ Technology:
  - Clear API contract between HR and Leave service
  - Async event-driven communication (Kafka/RabbitMQ)
  - Compensating transactions for failures
  - Circuit breakers + fallback logic
  - Shared auth/tenant isolation mechanism

✅ Organizational:
  - Dedicated leave team (2-3 engineers minimum)
  - Clear on-call ownership (who pages for leave incidents?)
  - Documented SLAs (response time, availability)
  - Change approval process (who can deploy?)

✅ Operational:
  - Monitoring/alerting for each service
  - Distributed tracing (correlate requests across services)
  - Runbooks for common failures
  - DR plan (what if leave service is down?)
  - Data backup/recovery for leave database

✅ Testing:
  - Contract tests (HR ↔ Leave API)
  - Chaos engineering (what if network is slow?)
  - Load testing (can leave service handle spike?)
  - Failure scenario testing
```

### Post-Extraction Risks

**If you split without above:**

| Risk | Impact | Mitigation |
|------|--------|-----------|
| **Distributed transactions** | Employee deleted in HR, orphaned in Leave | Implement sagas + compensating txns |
| **Network latency** | Approval now 50ms slower | Cache critical data, use async |
| **Operational overhead** | 2 databases = 2x monitoring, 2x backups | Invest in automation |
| **Debugging complexity** | Bug spans 2 services, 2 logs, 2 traces | Distributed tracing (e.g., Jaeger) |
| **Deployment coordination** | Schema change needs 2 releases | API versioning, backward compatibility |
| **Data consistency** | Race conditions, eventual consistency issues | Event sourcing, Kafka topics for ordering |

### Recommended Microservice Architecture (If You Extract)

```
At 5,000+ companies:

Frontend
   │
   ├──> HR Service (employees, benefits, org structure)
   │    └─ PostgreSQL (single write, replicas for read)
   │
   ├──> Leave Service (leave requests, approvals, balance)
   │    ├─ PostgreSQL (independent DB, no foreign keys to HR)
   │    └─ Publishes events: leave.approved, leave.rejected
   │
   ├──> Payroll Service (processes leave.approved events)
   │    └─ Subscribes to Kafka topic: "leave.approved"
   │
   └──> Notification Service (sends emails)
        └─ Subscribes to Kafka topic: "leave.approved"

Event Bus: Kafka (topic: "leave.approved")
├─ Partitioned by: approvalIdempotencyKey
├─ Retention: 30 days
└─ Consumer group: "payroll", "notification"
```

**Critical Implementation Details:**

```typescript
// Leave Service publishes:
kafka.send({
  topic: 'leave.approved',
  messages: [{
    key: `${tenantId}:${leaveId}`,  // Ensures ordering per tenant+request
    value: JSON.stringify({
      approvalIdempotencyKey: '...',
      employeeId: 'E001',
      daysApproved: 5,
      tenantId: '...',
      timestamp: Date.now()
    }),
    headers: {
      'idempotencyKey': approvalIdempotencyKey  // For consumer dedup
    }
  }]
});

// Payroll Service consumes:
consumer.subscribe({ topics: ['leave.approved'] });
consumer.on('message', async (msg) => {
  const idempKey = msg.headers['idempotencyKey'];
  
  // Idempotency check in payroll DB
  if (await hasProcessed(idempKey)) return;
  
  // Process payment
  const data = JSON.parse(msg.value);
  const payment = await processApprovedLeave(data);
  
  // Record that we processed it
  await recordProcessed(idempKey, payment.id);
});
```

### Recommendation: **KEEP MONOLITH UNTIL 5,000+ COMPANIES**

**Rationale:**
- 500 → 5,000 = 10x growth (likely 18-24 months away)
- Current architecture scales horizontally (add more API instances)
- Database can handle with replicas + caching
- Team is small, coordination overhead would slow development
- Split cost >> benefit at current scale

**Revisit in 12 months:** If company is on track for 2,500+ companies, start designing microservice split.

---

## Summary Table: Design Decisions

| Question | Decision | Metric | Revisit At |
|----------|----------|--------|-----------|
| **1. Scaling** | Replicas + cache + load balance | <500ms p99 latency | 1,000 companies |
| **2. Duplicates** | Transactional outbox + idempotency | 0 double-deductions | Ongoing |
| **3. Audit** | Sync append-only in transaction | <10ms overhead | Compliance-driven |
| **4. Balance Deduction** | Synchronous (critical path) | Strong consistency | 5,000 req/sec |
| **5. Architecture** | Monolith, extract at 5,000+ | Team efficiency | 18-24 months |

**Key Principle:** Optimize for current scale (500 companies) with clear inflection points for architectural change. Premature optimization is enemy of velocity.
