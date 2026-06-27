import { createConnection } from 'typeorm';
import { EmployeeEntity } from './entities/employee.entity';
import { LeaveRequestEntity, LeaveType, LeaveStatus } from './entities/leave-request.entity';

async function seed() {
  const connection = await createConnection({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'password',
    database: process.env.DB_NAME || 'leave_api',
    entities: [
      EmployeeEntity,
      LeaveRequestEntity,
    ],
    synchronize: false,
  });

  const queryRunner = connection.createQueryRunner();

  try {
    console.log('🌱 Starting seed...');

    const employees = [
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP001',
        name: 'Alice Johnson',
        annualLeaveBalance: 20,
      },
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP002',
        name: 'Bob Smith',
        annualLeaveBalance: 15,
      },
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP003',
        name: 'Charlie Brown',
        annualLeaveBalance: 18,
      },
    ];

    for (const emp of employees) {
      const employee = connection
        .getRepository(EmployeeEntity)
        .create(emp);
      await connection.getRepository(EmployeeEntity).save(employee);
      console.log(`✓ Created employee: ${emp.employeeId} - ${emp.name}`);
    }

    const leaveRequests = [
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP001',
        leaveType: LeaveType.ANNUAL,
        startDate: '2025-12-15',
        endDate: '2025-12-19',
        daysRequested: 5,
        reason: 'Holiday break',
        status: LeaveStatus.PENDING,
      },
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP002',
        leaveType: LeaveType.SICK,
        startDate: '2025-11-10',
        endDate: '2025-11-12',
        daysRequested: 3,
        reason: 'Medical appointment and recovery',
        status: LeaveStatus.APPROVED,
        approvedBy: 'manager-001',
        approvedAt: new Date('2025-11-09'),
      },
      {
        tenantId: 'tenant-001',
        employeeId: 'EMP003',
        leaveType: LeaveType.UNPAID,
        startDate: '2026-01-05',
        endDate: '2026-01-09',
        daysRequested: 5,
        reason: 'Personal matters',
        status: LeaveStatus.PENDING,
      },
    ];

    for (const leave of leaveRequests) {
      const leaveRequest = connection
        .getRepository(LeaveRequestEntity)
        .create(leave);
      await connection.getRepository(LeaveRequestEntity).save(leaveRequest);
      console.log(
        `✓ Created leave request: ${leave.employeeId} - ${leave.leaveType} (${leave.status})`,
      );
    }

    console.log('\n✅ Seed completed successfully!');
    console.log('\nTest Data Summary:');
    console.log('─────────────────────────────────────');
    console.log('Employees: 3');
    console.log('  - EMP001: Alice Johnson (20 days balance)');
    console.log('  - EMP002: Bob Smith (15 days balance)');
    console.log('  - EMP003: Charlie Brown (18 days balance)');
    console.log('\nLeave Requests: 3');
    console.log('  - EMP001: 5 days ANNUAL (PENDING)');
    console.log('  - EMP002: 3 days SICK (APPROVED)');
    console.log('  - EMP003: 5 days UNPAID (PENDING)');
  } catch (error) {
    console.error('❌ Seed failed:', error.message);
    throw error;
  } finally {
    await connection.close();
  }
}

seed().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
