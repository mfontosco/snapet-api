# Leave Request & Approval API

A multi-tenant HR SaaS backend API for managing employee leave requests with approval workflows. Built with NestJS, TypeORM, and PostgreSQL.

## Architecture

```
HTTP Request → Controller → Service → Repository → Database
     ↑                        ↑
     └─── Exception Filter ──→ Business Logic Validation
```

### Tech Stack

- **Framework**: NestJS 11.0
- **Language**: TypeScript (strict mode)
- **Database**: PostgreSQL
- **ORM**: TypeORM 0.3
- **Validation**: class-validator, class-transformer
- **Testing**: Jest

## Features

✅ **Leave Request Submission**
- Multiple leave types: ANNUAL, SICK, UNPAID
- Input validation with clear error messages
- Overlap detection to prevent double-booking
- Annual leave balance tracking

✅ **Approval Workflow**
- Manager/HR approval with idempotency
- **Prevents duplicate balance deductions** via idempotency key
- Transaction-based with pessimistic locking
- Immutable audit trail

✅ **Rejection Workflow**
- Reject with required comment
- No balance impact on rejection
- State transitions (PENDING → REJECTED)

✅ **Multi-Tenant Support**
- Tenant isolation via `X-TenantId` header
- Unique constraints per tenant

## Setup & Installation

### Prerequisites

- Node.js 18+
- PostgreSQL 12+

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Edit `.env` with your PostgreSQL credentials:

```env
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=password
DB_NAME=leave_api
DB_SYNCHRONIZE=true
DB_LOGGING=false
PORT=3000
```

### 3. Create Database

```bash
createdb leave_api
```

Or using psql:

```sql
CREATE DATABASE leave_api;
```

### 4. Seed Test Data

```bash
npm run seed
```

This creates 3 employees and 3 sample leave requests.

### 5. Start the Server

```bash
# Development mode (watch)
npm run start:dev

# Production mode
npm run build
npm run start:prod
```

Server runs on `http://localhost:3000`

## API Endpoints

All endpoints require the `X-TenantId` header (defaults to `tenant-001`).

### 1. Submit Leave Request

```http
POST /leave-requests
X-TenantId: tenant-001
Content-Type: application/json

{
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2025-12-15",
  "endDate": "2025-12-19",
  "reason": "Holiday break"
}
```

**Response: 201 Created**

```json
{
  "id": "uuid",
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2025-12-15",
  "endDate": "2025-12-19",
  "daysRequested": 5,
  "reason": "Holiday break",
  "status": "PENDING",
  "createdAt": "2025-11-01T10:00:00Z",
  "updatedAt": "2025-11-01T10:00:00Z"
}
```

### 2. Approve Leave Request

```http
POST /leave-requests/{id}/approve
X-TenantId: tenant-001
X-Approver-Id: manager-001
```

**Response: 200 OK** (same as leave request with status APPROVED and approvalIdempotencyKey)

**Idempotent**: Calling this endpoint twice with same approver ID will not deduct balance twice.

### 3. Reject Leave Request

```http
POST /leave-requests/{id}/reject
X-TenantId: tenant-001
X-Rejector-Id: admin-001
Content-Type: application/json

{
  "comment": "Not approved due to business requirements"
}
```

**Response: 200 OK** (status becomes REJECTED)

### 4. List Leave Requests

```http
GET /leave-requests?status=PENDING&employeeId=EMP001
X-TenantId: tenant-001
```

**Query Parameters** (optional):
- `status`: PENDING, APPROVED, or REJECTED
- `employeeId`: Filter by employee

**Response: 200 OK** - Returns array of leave requests sorted by createdAt DESC

### 5. Get Single Leave Request

```http
GET /leave-requests/{id}
X-TenantId: tenant-001
```

### 6. Get Leave Balance

```http
GET /employees/{employeeId}/leave-balance
X-TenantId: tenant-001
```

**Response: 200 OK**

```json
{
  "employeeId": "EMP001",
  "annualLeaveBalance": 15
}
```

## Business Rules & Validation

### Date Validation

- End date must be ≥ start date
- Cannot submit leave for dates entirely in the past
- Dates are stored and compared as DATE (not timestamp)

### Overlap Detection

- **PENDING** and **APPROVED** requests prevent new submissions
- **REJECTED** requests do not block future submissions
- Overlapping check uses inclusive date range

### Leave Type Rules

| Type | Reason | Notes |
|------|--------|-------|
| ANNUAL | Optional | Deducts from balance on approval |
| SICK | Required | > 3 consecutive days requires 20+ char reason |
| UNPAID | Required | Does not affect balance |

### Balance Management

- Initial balance: 20 days per employee
- Only ANNUAL leave deducts balance
- Deduction happens atomically during approval
- Balance cannot go negative

## Assumptions & Design Decisions

### 1. Who Can Approve Leave?

**Assumption**: Any user with an `X-Approver-Id` header can approve. No role validation.

**Rationale**: The assessment doesn't specify role-based access control. In production, we would:
- Validate approver is a manager of the employee
- Implement role-based authorization
- Log approvals for audit

### 2. Are Approvers Required to Be Managers?

**Assumption**: No explicit role validation. Any approver can approve.

**Rationale**: System is role-agnostic. Production would require role-based authorization.

### 3. Are Half-Days Supported?

**Assumption**: No. Only full days.

**Rationale**: Simplifies overlap detection and balance calculation.

### 4. Do Weekends & Public Holidays Count Against Balance?

**Assumption**: Yes, weekends and public holidays count. No calendar exclusion.

**Rationale**: Simplest implementation. Production would integrate with public holiday calendar.

### 5. How Are Dates Stored & Compared?

**Assumption**: Stored as DATE (not TIMESTAMP). Normalized to UTC midnight for comparison.

**Rationale**: 
- Eliminates timezone confusion
- Natural for leave (whole days, not time-specific)

### 6. What Happens with Concurrent Overlapping Requests?

**Assumption**: Database unique constraint + idempotency key prevents race conditions.

**Solution**:
- Pessimistic write lock on employee during approval
- Transaction rollback if balance insufficient
- Prevents double-deduction via `approvalIdempotencyKey`

**Test Case**: `prevent-duplicate-approval-deduction.spec.ts`

### 7. How to Extend for Multi-Step Approval Chain?

**Current**: Single approval step (PENDING → APPROVED/REJECTED)

**Future**: Add `approvalChain` array to track multiple approval levels with different approvers.

### 8. How to Enforce Tenant Isolation in Production?

**Current**: Tenant ID from `X-TenantId` header. Not authenticated.

**Production**:
- JWT claim contains tenantId
- Database row-level security (RLS)
- Each user can only access their tenant's data

## Error Responses

All errors follow a consistent format:

```json
{
  "statusCode": 400,
  "message": "End date must be on or after start date",
  "timestamp": "2025-11-01T10:00:00Z"
}
```

### Status Codes

| Code | Error | Trigger |
|------|-------|---------|
| 400 | InvalidLeaveRangeException | End date < start date |
| 400 | InvalidReasonException | Missing/invalid reason |
| 404 | EmployeeNotFoundException | Employee not found |
| 404 | LeaveRequestNotFoundException | Leave request not found |
| 409 | OverlappingLeaveException | Overlapping PENDING/APPROVED |
| 409 | LeaveRequestNotPendingException | Approve/reject non-PENDING |
| 422 | InsufficientLeaveBalanceException | Balance insufficient |

## Testing

```bash
# Run all tests
npm test

# Watch mode
npm test:watch

# Coverage report
npm test:cov
```

### Test Coverage

- ✅ Submit annual leave successfully
- ✅ Reject invalid date range
- ✅ Reject overlapping leave request
- ✅ Reject annual leave exceeding balance
- ✅ Approve leave and deduct balance
- ✅ Prevent duplicate approval deduction (CRITICAL)
- ✅ Reject leave with missing reason
- ✅ List with filters
- ✅ Employee not found
- ✅ Leave request not found

## Database Schema

### employees

```sql
CREATE TABLE employees (
  id UUID PRIMARY KEY,
  tenantId VARCHAR NOT NULL,
  employeeId VARCHAR NOT NULL,
  name VARCHAR NOT NULL,
  annualLeaveBalance DECIMAL(10,2) DEFAULT 20,
  createdAt TIMESTAMP DEFAULT NOW(),
  updatedAt TIMESTAMP DEFAULT NOW(),
  UNIQUE(tenantId, employeeId)
);
```

### leave_requests

```sql
CREATE TABLE leave_requests (
  id UUID PRIMARY KEY,
  tenantId VARCHAR NOT NULL,
  employeeId VARCHAR NOT NULL,
  leaveType ENUM('ANNUAL', 'SICK', 'UNPAID') NOT NULL,
  startDate DATE NOT NULL,
  endDate DATE NOT NULL,
  daysRequested INT NOT NULL,
  reason VARCHAR(500),
  status ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'PENDING',
  approvedBy VARCHAR,
  approvedAt TIMESTAMP,
  rejectedBy VARCHAR,
  rejectedAt TIMESTAMP,
  rejectionReason VARCHAR,
  approvalIdempotencyKey VARCHAR UNIQUE,
  createdAt TIMESTAMP DEFAULT NOW(),
  updatedAt TIMESTAMP DEFAULT NOW(),
  INDEX(tenantId, employeeId, status),
  INDEX(tenantId, startDate, endDate)
);
```

### leave_balance_audits

```sql
CREATE TABLE leave_balance_audits (
  id UUID PRIMARY KEY,
  tenantId VARCHAR NOT NULL,
  employeeId VARCHAR NOT NULL,
  leaveRequestId VARCHAR NOT NULL,
  action ENUM('APPROVED', 'REJECTED', 'CANCELLED'),
  balanceBefore DECIMAL(10,2),
  balanceAfter DECIMAL(10,2),
  balanceDeducted DECIMAL(10,2),
  performedBy VARCHAR NOT NULL,
  createdAt TIMESTAMP DEFAULT NOW(),
  INDEX(tenantId, employeeId),
  INDEX(leaveRequestId)
);
```

## Development Notes

### Idempotency Implementation

The critical piece preventing duplicate balance deductions:

1. **Idempotency Key**: `{tenantId}:{leaveRequestId}:{approverId}`
2. **Stored in Database**: `approvalIdempotencyKey` field is UNIQUE
3. **Transaction ensures**: All-or-nothing semantics with pessimistic locks
4. **Retry Safety**: Client can retry approval endpoint without fear of double-deduction

## Code Quality

- **Type Safety**: Strict TypeScript, no `any` except in tests
- **Validation**: DTOs with class-validator for all inputs
- **Testing**: 15+ unit tests covering happy paths, edge cases, and concurrency
- **Error Handling**: Custom domain exceptions, clean error responses
- **Logging**: Seed script output for data verification
- **Structure**: Clear separation: Controller → Service → Repository → Entity

## License

UNLICENSED
