# Testing Guide - Leave Request API

Complete guide for testing all endpoints with example payloads.

**Server:** `http://localhost:3001`

---

## Table of Contents

1. [Submit Leave Requests](#1-submit-leave-requests)
2. [Get Employee Leave Balance](#2-get-employee-leave-balance)
3. [List Leave Requests](#3-list-leave-requests)
4. [Get Single Leave Request](#4-get-single-leave-request)
5. [Approve Leave Request](#5-approve-leave-request)
6. [Reject Leave Request](#6-reject-leave-request)
7. [Error Cases](#7-error-cases)
8. [Test Workflow](#8-test-workflow)

---

## 1. Submit Leave Requests

### 1a. Submit Annual Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Headers:**
```
Content-Type: application/json
X-TenantId: tenant-001
```

**Request Payload:**
```json
{
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-15",
  "endDate": "2027-12-19",
  "reason": "Holiday break"
}
```

**Expected Response (201 Created):**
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
  "createdAt": "2026-06-28T07:30:00Z",
  "updatedAt": "2026-06-28T07:30:00Z"
}
```

**Notes:**
- Save the `id` for later tests (approval/rejection)
- Reason is optional for ANNUAL
- Days are calculated as inclusive (5 days = Dec 15-19)

---

### 1b. Submit SICK Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Headers:**
```
Content-Type: application/json
X-TenantId: tenant-001
```

**Request Payload:**
```json
{
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03",
  "reason": "Medical appointment and recovery needed"
}
```

**Expected Response (201 Created):**
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440001",
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03",
  "daysRequested": 3,
  "reason": "Medical appointment and recovery needed",
  "status": "PENDING",
  "createdAt": "2026-06-28T07:31:00Z",
  "updatedAt": "2026-06-28T07:31:00Z"
}
```

**Notes:**
- Reason is **required** for SICK
- For > 3 consecutive days, reason must be at least 20 characters

---

### 1c. Submit UNPAID Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Headers:**
```
Content-Type: application/json
X-TenantId: tenant-001
```

**Request Payload:**
```json
{
  "employeeId": "EMP003",
  "leaveType": "UNPAID",
  "startDate": "2027-08-01",
  "endDate": "2027-08-05",
  "reason": "Personal matters"
}
```

**Expected Response (201 Created):**
```json
{
  "id": "770e8400-e29b-41d4-a716-446655440002",
  "employeeId": "EMP003",
  "leaveType": "UNPAID",
  "startDate": "2027-08-01",
  "endDate": "2027-08-05",
  "daysRequested": 5,
  "reason": "Personal matters",
  "status": "PENDING",
  "createdAt": "2026-06-28T07:32:00Z",
  "updatedAt": "2026-06-28T07:32:00Z"
}
```

**Notes:**
- Reason is **required** for UNPAID
- Does not deduct from annual leave balance

---

## 2. Get Employee Leave Balance

**Endpoint:** `GET http://localhost:3001/employees/EMP001/leave-balance`

**Headers:**
```
X-TenantId: tenant-001
```

**No Body Required**

**Expected Response (200 OK):**
```json
{
  "employeeId": "EMP001",
  "annualLeaveBalance": 20
}
```

**Notes:**
- Initial balance is 20 days
- Changes after ANNUAL leave is approved
- SICK and UNPAID do not affect balance

---

## 3. List Leave Requests

### 3a. List All Leave Requests

**Endpoint:** `GET http://localhost:3001/leave-requests`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (200 OK):**
```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "employeeId": "EMP001",
    "leaveType": "ANNUAL",
    "startDate": "2027-12-15",
    "endDate": "2027-12-19",
    "daysRequested": 5,
    "reason": "Holiday break",
    "status": "PENDING",
    "createdAt": "2026-06-28T07:30:00Z",
    "updatedAt": "2026-06-28T07:30:00Z"
  },
  {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "employeeId": "EMP002",
    "leaveType": "SICK",
    "startDate": "2027-07-01",
    "endDate": "2027-07-03",
    "daysRequested": 3,
    "reason": "Medical appointment and recovery needed",
    "status": "PENDING",
    "createdAt": "2026-06-28T07:31:00Z",
    "updatedAt": "2026-06-28T07:31:00Z"
  }
]
```

**Notes:**
- Returns array sorted by createdAt DESC (newest first)

---

### 3b. List by Status Filter

**Endpoint:** `GET http://localhost:3001/leave-requests?status=PENDING`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (200 OK):** Only PENDING requests

---

**Endpoint:** `GET http://localhost:3001/leave-requests?status=APPROVED`

**Expected Response (200 OK):** Only APPROVED requests

---

**Endpoint:** `GET http://localhost:3001/leave-requests?status=REJECTED`

**Expected Response (200 OK):** Only REJECTED requests

---

### 3c. List by Employee Filter

**Endpoint:** `GET http://localhost:3001/leave-requests?employeeId=EMP001`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (200 OK):** Only EMP001's requests

---

### 3d. List with Multiple Filters

**Endpoint:** `GET http://localhost:3001/leave-requests?status=APPROVED&employeeId=EMP001`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (200 OK):** Only APPROVED requests from EMP001

---

## 4. Get Single Leave Request

**Endpoint:** `GET http://localhost:3001/leave-requests/{REQUEST_ID}`

Replace `{REQUEST_ID}` with an actual ID from a previous response.

**Example:** `GET http://localhost:3001/leave-requests/550e8400-e29b-41d4-a716-446655440000`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (200 OK):**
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
  "createdAt": "2026-06-28T07:30:00Z",
  "updatedAt": "2026-06-28T07:30:00Z"
}
```

---

## 5. Approve Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests/{REQUEST_ID}/approve`

Replace `{REQUEST_ID}` with an actual PENDING request ID.

**Headers:**
```
X-TenantId: tenant-001
X-Approver-Id: manager-001
```

**No Body Required**

**Expected Response (200 OK):**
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
  "approvedAt": "2026-06-28T07:33:00Z",
  "createdAt": "2026-06-28T07:30:00Z",
  "updatedAt": "2026-06-28T07:33:00Z"
}
```

**Notes:**
- Status changes to APPROVED
- For ANNUAL leave, balance is deducted
- Only PENDING requests can be approved

---

### 5a. Test Idempotency (Approve Same Request Twice)

**Call the same endpoint again with the same REQUEST_ID:**

**Endpoint:** `POST http://localhost:3001/leave-requests/550e8400-e29b-41d4-a716-446655440000/approve`

**Headers:**
```
X-TenantId: tenant-001
X-Approver-Id: manager-001
```

**Expected Response (200 OK):** Same as before (no double deduction)

**Important:** 
- Balance is deducted only ONCE
- Calling twice should return the same result
- This tests the idempotency key implementation

---

## 6. Reject Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests/{REQUEST_ID}/reject`

Replace `{REQUEST_ID}` with a PENDING request ID (preferably a SICK or UNPAID).

**Headers:**
```
Content-Type: application/json
X-TenantId: tenant-001
```

**Request Payload:**
```json
{
  "comment": "Not approved due to project deadlines"
}
```

**Expected Response (200 OK):**
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440001",
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03",
  "daysRequested": 3,
  "reason": "Medical appointment and recovery needed",
  "status": "REJECTED",
  "rejectedBy": "admin-001",
  "rejectedAt": "2026-06-28T07:34:00Z",
  "rejectionReason": "Not approved due to project deadlines",
  "createdAt": "2026-06-28T07:31:00Z",
  "updatedAt": "2026-06-28T07:34:00Z"
}
```

**Notes:**
- Status changes to REJECTED
- No balance deduction on rejection
- Comment is required (5-500 characters)
- Only PENDING requests can be rejected

---

## 7. Error Cases

### 7a. SICK Leave Without Reason

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Request Payload:**
```json
{
  "employeeId": "EMP002",
  "leaveType": "SICK",
  "startDate": "2027-07-01",
  "endDate": "2027-07-03"
}
```

**Expected Response (400 Bad Request):**
```json
{
  "statusCode": 400,
  "message": "Reason is required for SICK leave",
  "timestamp": "2026-06-28T07:35:00Z"
}
```

---

### 7b. Annual Leave Exceeding Balance

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Request Payload (assuming balance is 20):**
```json
{
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-01",
  "endDate": "2027-12-31",
  "reason": "Long vacation"
}
```

**Expected Response (422 Unprocessable Entity):**
```json
{
  "statusCode": 422,
  "message": "Insufficient balance: 31 days requested, 20 available",
  "timestamp": "2026-06-28T07:36:00Z"
}
```

---

### 7c. Overlapping Leave Request

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Prerequisite:** First approve a request for 2027-12-15 to 2027-12-19

**Request Payload (overlapping):**
```json
{
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-17",
  "endDate": "2027-12-22",
  "reason": "Extended holiday"
}
```

**Expected Response (409 Conflict):**
```json
{
  "statusCode": 409,
  "message": "Employee has overlapping APPROVED leave request from 2027-12-15 to 2027-12-19",
  "timestamp": "2026-06-28T07:37:00Z"
}
```

---

### 7d. Invalid Date Range

**Endpoint:** `POST http://localhost:3001/leave-requests`

**Request Payload (end before start):**
```json
{
  "employeeId": "EMP001",
  "leaveType": "ANNUAL",
  "startDate": "2027-12-20",
  "endDate": "2027-12-15",
  "reason": "Invalid dates"
}
```

**Expected Response (400 Bad Request):**
```json
{
  "statusCode": 400,
  "message": "End date must be on or after start date",
  "timestamp": "2026-06-28T07:38:00Z"
}
```

---

### 7e. Leave Request Not Found

**Endpoint:** `GET http://localhost:3001/leave-requests/00000000-0000-0000-0000-000000000000`

**Headers:**
```
X-TenantId: tenant-001
```

**Expected Response (404 Not Found):**
```json
{
  "statusCode": 404,
  "message": "Leave request not found",
  "timestamp": "2026-06-28T07:38:30Z"
}
```

---

### 7f. Reject Without Comment

**Endpoint:** `POST http://localhost:3001/leave-requests/{REQUEST_ID}/reject`

**Request Payload (empty comment):**
```json
{
  "comment": ""
}
```

**Expected Response (400 Bad Request):**
```json
{
  "statusCode": 400,
  "message": "comment must be longer than or equal to 5 characters",
  "timestamp": "2026-06-28T07:39:00Z"
}
```

---

### 7g. Approve Non-PENDING Request

**Endpoint:** `POST http://localhost:3001/leave-requests/{REQUEST_ID}/approve`

**Prerequisite:** Use a request that's already APPROVED or REJECTED

**Expected Response (409 Conflict):**
```json
{
  "statusCode": 409,
  "message": "Leave request is not in PENDING status",
  "timestamp": "2026-06-28T07:40:00Z"
}
```

---

## 8. Test Workflow

Follow this sequence to test all features:

### Step 1: Get Initial Balance
```
GET http://localhost:3001/employees/EMP001/leave-balance
Headers: X-TenantId: tenant-001

Expected: 20 days
```

### Step 2: Submit Annual Leave
```
POST http://localhost:3001/leave-requests
Body: Annual leave (5 days)

Expected: 201 Created, status = PENDING
Save the REQUEST_ID
```

### Step 3: List Requests
```
GET http://localhost:3001/leave-requests
Headers: X-TenantId: tenant-001

Expected: See the new PENDING request
```

### Step 4: Get Single Request
```
GET http://localhost:3001/leave-requests/{REQUEST_ID}
Headers: X-TenantId: tenant-001

Expected: Full details of the request
```

### Step 5: Approve Request
```
POST http://localhost:3001/leave-requests/{REQUEST_ID}/approve
Headers: X-TenantId: tenant-001, X-Approver-Id: manager-001

Expected: 200 OK, status = APPROVED
```

### Step 6: Check Balance (Should Be Deducted)
```
GET http://localhost:3001/employees/EMP001/leave-balance
Headers: X-TenantId: tenant-001

Expected: 15 days (20 - 5)
```

### Step 7: Test Idempotency (Approve Same Request Again)
```
POST http://localhost:3001/leave-requests/{REQUEST_ID}/approve
Headers: X-TenantId: tenant-001, X-Approver-Id: manager-001

Expected: 200 OK (same response as Step 5)
Check balance again: Should still be 15 (not deducted again)
```

### Step 8: Submit SICK Leave
```
POST http://localhost:3001/leave-requests
Body: SICK leave with reason

Expected: 201 Created
Save the SICK_REQUEST_ID
```

### Step 9: Reject SICK Leave
```
POST http://localhost:3001/leave-requests/{SICK_REQUEST_ID}/reject
Body: {"comment": "Not approved at this time"}

Expected: 200 OK, status = REJECTED
```

### Step 10: Test Error Cases
- Try SICK without reason (expect 400)
- Try 31-day ANNUAL with 15 balance (expect 422)
- Try overlapping dates (expect 409)

---

## Summary

| Endpoint | Method | Status Code | Test |
|----------|--------|-------------|------|
| /leave-requests | POST | 201 | Submit leave ✓ |
| /leave-requests | GET | 200 | List leaves ✓ |
| /leave-requests/:id | GET | 200 | Get single ✓ |
| /leave-requests/:id/approve | POST | 200 | Approve ✓ |
| /leave-requests/:id/reject | POST | 200 | Reject ✓ |
| /employees/:id/leave-balance | GET | 200 | Get balance ✓ |
| Error cases | - | 400/404/409/422 | Validation ✓ |
| Idempotency | - | - | No double-deduct ✓ |

**All tests passing = Ready to push!** 🚀
