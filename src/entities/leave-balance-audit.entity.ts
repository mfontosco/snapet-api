import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  Index,
} from 'typeorm';
import { EmployeeEntity } from './employee.entity';
import { LeaveRequestEntity } from './leave-request.entity';

export enum AuditAction {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

@Entity('leave_balance_audits')
@Index(['tenantId', 'employeeId'])
@Index(['leaveRequestId'])
export class LeaveBalanceAuditEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  tenantId: string;

  @Column()
  employeeId: string;

  @Column()
  leaveRequestId: string;

  @Column({ type: 'enum', enum: AuditAction })
  action: AuditAction;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  balanceBefore: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  balanceAfter: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  balanceDeducted: number;

  @Column()
  performedBy: string;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @ManyToOne(() => EmployeeEntity, (employee) => employee.balanceAudits)
  employee: EmployeeEntity;

  @ManyToOne(() => LeaveRequestEntity, (leaveRequest) => leaveRequest.audits)
  leaveRequest: LeaveRequestEntity;
}
