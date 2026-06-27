import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  Index,
} from 'typeorm';
import { LeaveRequestEntity } from './leave-request.entity';
import { LeaveBalanceAuditEntity } from './leave-balance-audit.entity';

@Entity('employees')
@Index(['tenantId', 'employeeId'], { unique: true })
export class EmployeeEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  tenantId: string;

  @Column()
  employeeId: string;

  @Column()
  name: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 20 })
  annualLeaveBalance: number;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP', onUpdate: 'CURRENT_TIMESTAMP' })
  updatedAt: Date;

  @OneToMany(
    () => LeaveRequestEntity,
    (leaveRequest) => leaveRequest.employee,
  )
  leaveRequests: LeaveRequestEntity[];

  @OneToMany(() => LeaveBalanceAuditEntity, (audit) => audit.employee)
  balanceAudits: LeaveBalanceAuditEntity[];
}
