# Quick Start Guide - Leave Request API

For interviewers who want to run this code immediately.

## TL;DR - Get Running in 3 Minutes

### Prerequisites Check
```bash
node --version  # Should be 18+
npm --version   # Should be 8+
```

If you don't have PostgreSQL running locally, you have two options:
- **Option A**: Install and run PostgreSQL locally
- **Option B**: Use Docker (see "Docker Option" below)

### Option A: Local Setup (Recommended for First Run)

```bash
# 1. Install dependencies
npm install

# 2. Copy environment config
cp .env.example .env

# 3. Create database
createdb leave_api

# 4. Seed test data (creates 3 employees, 3 leave requests)
npm run seed

# 5. Start server (will auto-create tables via TypeORM synchronize)
npm run start:dev
```

**Server runs on**: `http://localhost:3000`

### Option B: Docker Option (If PostgreSQL not installed)

```bash
# Start PostgreSQL in Docker
docker run --name postgres-leave-api -e POSTGRES_PASSWORD=password -p 5432:5432 -d postgres:15

# Wait 5 seconds for DB to start, then proceed with steps 1-5 above
sleep 5
npm install && npm run seed && npm run start:dev
```

---

## Test The API

### Run Tests (In a new terminal)
```bash
npm test
```

Expected: ✅ **14 tests passing**

### Call the API (In a new terminal)

**1. Submit a leave request:**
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

Expected: `201 Created` with leave request ID

**2. Get employee's leave balance:**
```bash
curl http://localhost:3000/employees/EMP001/leave-balance \
  -H "X-TenantId: tenant-001"
```

Expected: `{ "employeeId": "EMP001", "annualLeaveBalance": 20 }`

**3. List leave requests:**
```bash
curl http://localhost:3000/leave-requests \
  -H "X-TenantId: tenant-001"
```

Expected: Array of leave requests sorted by creation date (newest first)

**4. Approve a leave request:**
```bash
# Get a leave request ID from step 3, then use it here:
curl -X POST http://localhost:3000/leave-requests/{REQUEST_ID}/approve \
  -H "X-TenantId: tenant-001" \
  -H "X-Approver-Id: manager-001"
```

Expected: `200 OK` with updated leave request (status: APPROVED)

**5. Reject a leave request:**
```bash
curl -X POST http://localhost:3000/leave-requests/{REQUEST_ID}/reject \
  -H "Content-Type: application/json" \
  -H "X-TenantId: tenant-001" \
  -d '{
    "comment": "Not approved at this time"
  }'
```

Expected: `200 OK` with updated leave request (status: REJECTED)

---

## Documentation

| File | What's In It |
|------|--------------|
| **README.md** | Full API docs, business rules, error codes, design decisions |
| **DESIGN_NOTES.md** | System design answers (scaling, events, audit, sync/async, monolith/micro) |
| **DEBUGGING.md** | Deep dive on duplicate balance deduction problem and solution |
| **AI_REFLECTION.md** | How AI was used, what was modified, what decisions were human |
| **IMPLEMENTATION_SUMMARY.md** | Quick overview of what was built |

---

## Code Structure

```
src/
├── controllers/          # HTTP endpoints (request/response)
│   ├── leave-request.controller.ts
│   └── employee.controller.ts
├── services/             # Business logic (validation, transactions)
│   ├── leave-request.service.ts
│   ├── employee.service.ts
│   └── leave-request.service.spec.ts  # 14 tests
├── entities/             # Database models (TypeORM)
│   ├── employee.entity.ts
│   ├── leave-request.entity.ts
│   └── leave-balance-audit.entity.ts
├── dtos/                 # Input/output validation
│   └── leave-request.dto.ts
├── exceptions/           # Custom error classes
│   ├── domain.exceptions.ts
│   └── http-exception.filter.ts
├── utils/                # Helper functions
│   └── leave.utils.ts
├── app.module.ts         # Dependency injection wiring
├── main.ts               # Entry point
└── seed.ts               # Test data generation
```

---

## Key Features to Explore

### 1. Idempotency (The Critical Feature)
- Try calling approve twice with same approver ID
- Balance only deducts once ✅
- See: `src/services/leave-request.service.ts` lines 118-215

### 2. Transaction Safety
- Pessimistic locks prevent race conditions
- See: `src/services/leave-request.service.ts` lines 80-90

### 3. Validation
- Date range validation (end >= start, not in past)
- Balance checking before deduction
- Overlap detection
- See: `src/services/leave-request.service.ts` lines 228-310

### 4. Multi-Tenant Isolation
- All queries filtered by X-TenantId header
- See: Controllers and services

### 5. Tests Cover Concurrency
- Specific test for "prevent duplicate approval"
- See: `src/services/leave-request.service.spec.ts` line 285

---

## Stopping the Server

```bash
# Press Ctrl+C in the terminal where server is running
```

---

## Troubleshooting

### "Port 3000 already in use"
```bash
# Change port in .env
PORT=3001
```

### "Cannot connect to PostgreSQL"
- Check PostgreSQL is running: `psql -U postgres`
- Check credentials in .env match your setup
- Or use Docker option above

### "TypeORM synchronize not creating tables"
- Make sure `DB_SYNCHRONIZE=true` in .env
- Restart server
- Tables auto-create on first run

### Tests failing with date errors
- Dates must be in future (tests use 2027-12-01+)
- This is intentional (validates no past dates)

### "npm ERR! Cannot find module @nestjs/typeorm"
```bash
npm install --legacy-peer-deps
```

---

## What This Code Demonstrates

✅ **Clean Architecture**: Controller → Service → Repository → Entity
✅ **Concurrency**: Idempotency keys + pessimistic locks + transactions
✅ **Validation**: Input validation + business logic checks
✅ **Error Handling**: Custom exceptions + clean HTTP responses
✅ **Testing**: 14 tests covering happy paths and edge cases
✅ **Documentation**: Clear code + comprehensive docs
✅ **Multi-Tenancy**: Tenant isolation at every layer
✅ **Database**: Proper indexes, constraints, relationships

---

## Next Steps

1. **Read the README** for full API documentation
2. **Check DESIGN_NOTES.md** for architectural thinking
3. **Run the tests** to verify everything works
4. **Try the API calls** above to see the system in action
5. **Review the code** - it's clean and well-commented

---

## Questions?

- **How does approval work?** → See `controllers/leave-request.controller.ts` POST approve endpoint
- **Why synchronous balance deduction?** → See DESIGN_NOTES.md Question 4
- **How does idempotency work?** → See DEBUGGING.md and services/leave-request.service.ts
- **Can I see the database?** → After `npm run seed`, connect with:
  ```bash
  psql -U postgres -d leave_api -c "\dt"  # List tables
  ```

**Happy coding!** 🚀
