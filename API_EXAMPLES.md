# API Examples - Leave Request & Approval API

Complete reference for testing the API with curl examples and expected responses.

## Setup

Make sure the server is running:
```bash
npm run start:dev
```

Server will be at: `http://localhost:3000`

---

## 1. Submit Leave Request (POST)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "employeeId": "EMP001",
    "leaveType": "ANNUAL",
    "startDate": "2027-12-15",
    "endDate": "2027-12-19",
    "reason": "Holiday break"
  }'
```

### Response (201 Created)
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-15",
  "endDate": "2027-12-19",
  "daysRequested": 5,
  "reason": "Holiday break",
  "status": "PENDING",
  "approvedBy": null,
  "approvedAt": null,
  "rejectedBy": null,
  "rejectedAt": null,
  "rejectionReason": null,
  "createdAt": "2026-06-28T10:30:00Z",
  "updatedAt": "2026-06-28T10:30:00Z"
}
```

---

## 2. Submit SICK Leave (Requires Reason)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "employeeId": "EMP002",
    "leaveType": "SICK",
    "startDate": "2027-07-01",
    "endDate": "2027-07-03",
    "reason": "Medical appointment and recovery period"
  }'
```

### Response (201 Created)
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440001",
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03",
  "daysRequested": 3,
  "reason": "Medical appointment and recovery period",
  "status": "PENDING",
  "createdAt": "2026-06-28T10:31:00Z",
  "updatedAt": "2026-06-28T10:31:00Z"
}
```

---

## 3. Submit SICK Leave Without Reason (Error)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "employeeId": "EMP002",
    "leaveType": "SICK",
    "startDate": "2027-07-01",
    "endDate": "2027-07-03"
  }'
```

### Response (400 Bad Request)
```json
{
  "statusCode": 400,
  "message": "Reason is required for SICK leave",
  "timestamp": "2026-06-28T10:31:30Z"
}
```

---

## 4. Submit Leave Exceeding Balance (Error)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "employeeId": "EMP001",
    "leaveType": "ANNUAL",
    "startDate": "2027-12-15",
    "endDate": "2027-12-31",
    "reason": "Long vacation"
  }'
```

### Response (422 Unprocessable Entity)
```json
{
  "statusCode": 422,
  "message": "Insufficient balance: 17 days requested, 20 available",
  "timestamp": "2026-06-28T10:32:00Z"
}
```

---

## 5. Submit Overlapping Leave (Error)

### Prerequisites
- First request already approved: 2027-12-15 to 2027-12-19

### Request
```bash
curl -X POST http://localhost:3000/leave-requests \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "employeeId": "EMP001",
    "leaveType": "ANNUAL",
    "startDate": "2027-12-17",
    "endDate": "2027-12-22"
  }'
```

### Response (409 Conflict)
```json
{
  "statusCode": 409,
  "message": "Employee has overlapping APPROVED leave request from 2027-12-15 to 2027-12-19",
  "timestamp": "2026-06-28T10:32:30Z"
}
```

---

## 6. Approve Leave Request (POST)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests/550e8400-e29b-41d4-a716-446655440000/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"
```

### Response (200 OK)
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-15",
  "endDate": "2027-12-19",
  "daysRequested": 5,
  "reason": "Holiday break",
  "status": "APPROVED",
  "approvedBy": "manager-001",
  "approvedAt": "2026-06-28T10:33:00Z",
  "rejectedBy": null,
  "rejectedAt": null,
  "rejectionReason": null,
  "createdAt": "2026-06-28T10:30:00Z",
  "updatedAt": "2026-06-28T10:33:00Z"
}
```

---

## 7. Approve Same Request Again (Idempotency - No Double Deduction!)

### Request (Same as step 6)
```bash
curl -X POST http://localhost:3000/leave-requests/550e8400-e29b-41d4-a716-446655440000/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"
```

### Response (200 OK - Same as before, no duplicate deduction)
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "employeeId": "EMP001",
  "status": "APPROVED",
  "approvedBy": "manager-001",
  "approvedAt": "2026-06-28T10:33:00Z"
}
```

**Important**: Balance was only deducted once, not twice. The idempotency key prevented the duplicate deduction.

---

## 8. Reject Leave Request (POST)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests/660e8400-e29b-41d4-a716-446655440001/reject \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "comment": "Not approved at this time due to project deadlines"
  }'
```

### Response (200 OK)
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440001",
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03",
  "daysRequested": 3,
  "status": "REJECTED",
  "rejectedBy": "admin-001",
  "rejectedAt": "2026-06-28T10:34:00Z",
  "rejectionReason": "Not approved at this time due to project deadlines",
  "createdAt": "2026-06-28T10:31:00Z",
  "updatedAt": "2026-06-28T10:34:00Z"
}
```

---

## 9. Reject Without Comment (Error)

### Request
```bash
curl -X POST http://localhost:3000/leave-requests/660e8400-e29b-41d4-a716-446655440001/reject \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "comment": ""
  }'
```

### Response (400 Bad Request)
```json
{
  "statusCode": 400,
  "message": "comment must be longer than or equal to 5 characters",
  "timestamp": "2026-06-28T10:34:30Z"
}
```

---

## 10. Get Leave Balance (GET)

### Request
```bash
curl http://localhost:3000/employees/EMP001/leave-balance \
  -H "X-TenantId: tenant-001"
```

### Response (200 OK)
```json
{
  "employeeId": "EMP001",
  "annualLeaveBalance": 15
}
```

**Note**: Balance is 15 because we approved a 5-day request (20 - 5 = 15)

---

## 11. List Leave Requests (GET)

### Request - All requests
```bash
curl http://localhost:3000/leave-requests \
  -H "X-TenantId: tenant-001"
```

### Request - Filter by status
```bash
curl "http://localhost:3000/leave-requests?status=PENDING" \
  -H "X-TenantId: tenant-001"
```

### Request - Filter by employee
```bash
curl "http://localhost:3000/leave-requests?employeeId=EMP001" \
  -H "X-TenantId: tenant-001"
```

### Request - Filter by both
```bash
curl "http://localhost:3000/leave-requests?status=APPROVED&employeeId=EMP001" \
  -H "X-TenantId: tenant-001"
```

### Response (200 OK)
```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "employeeId": "EMP001",
    "leaveType": "ANNUAL",
    "startDate": "2027-12-15",
    "endDate": "2027-12-19",
    "daysRequested": 5,
    "status": "APPROVED",
    "approvedBy": "manager-001",
    "approvedAt": "2026-06-28T10:33:00Z",
    "createdAt": "2026-06-28T10:30:00Z",
    "updatedAt": "2026-06-28T10:33:00Z"
  }
]
```

---

## 12. Get Single Leave Request (GET)

### Request
```bash
curl http://localhost:3000/leave-requests/550e8400-e29b-41d4-a716-446655440000 \
  -H "X-TenantId: tenant-001"
```

### Response (200 OK)
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-15",
  "endDate": "2027-12-19",
  "daysRequested": 5,
  "reason": "Holiday break",
  "status": "APPROVED",
  "approvedBy": "manager-001",
  "approvedAt": "2026-06-28T10:33:00Z",
  "createdAt": "2026-06-28T10:30:00Z",
  "updatedAt": "2026-06-28T10:33:00Z"
}
```

---

## 13. Not Found Error (GET)

### Request
```bash
curl http://localhost:3000/leave-requests/00000000-0000-0000-0000-000000000000 \
  -H "X-TenantId: tenant-001"
```

### Response (404 Not Found)
```json
{
  "statusCode": 404,
  "message": "Leave request not found",
  "timestamp": "2026-06-28T10:35:00Z"
}
```

---

## Headers Reference

All endpoints require:

| Header | Value | Required | Example |
|--------|-------|----------|---------|
| `X-TenantId` | Tenant identifier | Yes | `tenant-001` |
| `X-Approver-Id` | Approver ID (approval only) | Approval endpoint | `manager-001` |
| `Content-Type` | `application/json` | POST/PUT | `application/json` |

---

## Testing Workflow

### Recommended test sequence:
1. **List requests** (see existing data)
2. **Get balance** (check starting balance)
3. **Submit leave** (create new request)
4. **List requests** (see new one as PENDING)
5. **Approve leave** (changes status to APPROVED)
6. **Get balance** (verify deduction happened)
7. **Try approve again** (idempotency - should succeed without re-deducting)
8. **Reject a request** (test rejection workflow)
9. **Submit invalid leave** (test validation errors)

---

## Database State After Seeding

Three employees are pre-created:

| Employee | ID | Initial Balance | Status |
|----------|----|-|-|
| Alice Johnson | EMP001 | 20 | Active |
| Bob Smith | EMP002 | 15 | Active |
| Charlie Brown | EMP003 | 18 | Active |

Three sample requests exist:

| Employee | Type | Days | Status |
|----------|------|------|--------|
| EMP001 | ANNUAL | 5 | PENDING |
| EMP002 | SICK | 3 | APPROVED |
| EMP003 | UNPAID | 5 | PENDING |

You can approve/reject these to test workflows.

---

## Common Patterns

### Approve and then check balance changed:
```bash
# Approve
curl -X POST http://localhost:3000/leave-requests/{ID}/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"

# Check balance
curl http://localhost:3000/employees/EMP001/leave-balance \
  -H "X-TenantId: tenant-001"
```

### Submit, approve, then re-approve (test idempotency):
```bash
# Submit
REQ_ID=$(curl -s -X POST http://localhost:3000/leave-requests ... | jq -r '.id')

# Approve (first call)
curl -X POST http://localhost:3000/leave-requests/$REQ_ID/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"

# Approve again (idempotency - no double deduction!)
curl -X POST http://localhost:3000/leave-requests/$REQ_ID/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"
```

---

## Tips

- Use `jq` to pretty-print JSON: `curl ... | jq`
- Use `jq -r '.id'` to extract values for use in next request
- Replace `{ID}` with actual leave request ID from previous responses
- Always include `X-TenantId` header (defaults to `tenant-001` if server has defaults)
- Test error cases to see validation in action
- Try approving the same request twice to see idempotency working

---

**Happy testing!** 🚀
