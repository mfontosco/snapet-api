import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LeaveRequestEntity, LeaveType, LeaveStatus } from '../entities/leave-request.entity';
import { EmployeeEntity } from '../entities/employee.entity';
import { LeaveBalanceAuditEntity, AuditAction } from '../entities/leave-balance-audit.entity';
import { SubmitLeaveRequestDto, ListLeaveRequestsQueryDto } from '../dtos/leave-request.dto';
import {
  InvalidLeaveRangeException,
  OverlappingLeaveException,
  InsufficientLeaveBalanceException,
  LeaveRequestNotPendingException,
  LeaveRequestNotFoundException,
  InvalidReasonException,
} from '../exceptions/domain.exceptions';
import {
  calculateLeaveDays,
  datesOverlap,
  isDateInPast,
  generateApprovalIdempotencyKey,
} from '../utils/leave.utils';
import { EmployeeService } from './employee.service';

@Injectable()
export class LeaveRequestService {
  constructor(
    @InjectRepository(LeaveRequestEntity)
    private leaveRequestRepository: Repository<LeaveRequestEntity>,
    @InjectRepository(EmployeeEntity)
    private employeeRepository: Repository<EmployeeEntity>,
    @InjectRepository(LeaveBalanceAuditEntity)
    private auditRepository: Repository<LeaveBalanceAuditEntity>,
    private employeeService: EmployeeService,
    private dataSource: DataSource,
  ) {}

  async submitLeaveRequest(
    tenantId: string,
    dto: SubmitLeaveRequestDto,
  ): Promise<LeaveRequestEntity> {
    const { employeeId, leaveType, startDate, endDate, reason } = dto;

    this.validateDateRange(startDate, endDate);
    this.validateReasonRequirement(leaveType, reason);

    const employee = await this.employeeService.getEmployee(tenantId, employeeId);
    const daysRequested = calculateLeaveDays(startDate, endDate);

    await this.checkOverlappingLeaveRequests(tenantId, employeeId, startDate, endDate);

    if (leaveType === LeaveType.ANNUAL) {
      if (daysRequested > employee.annualLeaveBalance) {
        throw new InsufficientLeaveBalanceException(
          `Insufficient balance: ${daysRequested} days requested, ${employee.annualLeaveBalance} available`,
        );
      }
    }

    const leaveRequest = this.leaveRequestRepository.create({
      tenantId,
      employeeId,
      leaveType,
      startDate,
      endDate,
      daysRequested,
      reason,
      status: LeaveStatus.PENDING,
    });

    return this.leaveRequestRepository.save(leaveRequest);
  }

  async approveLeaveRequest(
    tenantId: string,
    leaveRequestId: string,
    approverId: string,
  ): Promise<LeaveRequestEntity> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.startTransaction();

    try {
      const leaveRequest = await queryRunner.manager.findOne(
        LeaveRequestEntity,
        {
          where: { id: leaveRequestId, tenantId },
          lock: { mode: 'pessimistic_write' },
        },
      );

      if (!leaveRequest) {
        await queryRunner.rollbackTransaction();
        throw new LeaveRequestNotFoundException();
      }

      if (leaveRequest.status !== LeaveStatus.PENDING) {
        await queryRunner.rollbackTransaction();
        throw new LeaveRequestNotPendingException();
      }

      const idempotencyKey = generateApprovalIdempotencyKey(
        leaveRequestId,
        approverId,
        tenantId,
      );

      if (leaveRequest.approvalIdempotencyKey === idempotencyKey) {
        await queryRunner.rollbackTransaction();
        return leaveRequest;
      }

      const employee = await queryRunner.manager.findOne(EmployeeEntity, {
        where: { id: leaveRequest.employeeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!employee) {
        await queryRunner.rollbackTransaction();
        throw new Error('Employee not found');
      }

      if (leaveRequest.leaveType === LeaveType.ANNUAL) {
        if (leaveRequest.daysRequested > employee.annualLeaveBalance) {
          await queryRunner.rollbackTransaction();
          throw new InsufficientLeaveBalanceException(
            `Insufficient balance during approval: ${leaveRequest.daysRequested} days requested, ${employee.annualLeaveBalance} available`,
          );
        }

        const balanceBefore = employee.annualLeaveBalance;
        const balanceAfter = balanceBefore - leaveRequest.daysRequested;

        employee.annualLeaveBalance = balanceAfter;
        await queryRunner.manager.save(employee);

        const audit = this.auditRepository.create({
          tenantId,
          employeeId: employee.employeeId,
          leaveRequestId,
          action: AuditAction.APPROVED,
          balanceBefore,
          balanceAfter,
          balanceDeducted: leaveRequest.daysRequested,
          performedBy: approverId,
        });
        await queryRunner.manager.save(audit);
      }

      leaveRequest.status = LeaveStatus.APPROVED;
      leaveRequest.approvedBy = approverId;
      leaveRequest.approvedAt = new Date();
      leaveRequest.approvalIdempotencyKey = idempotencyKey;

      await queryRunner.manager.save(leaveRequest);
      await queryRunner.commitTransaction();

      return leaveRequest;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async rejectLeaveRequest(
    tenantId: string,
    leaveRequestId: string,
    rejectedBy: string,
    rejectionReason: string,
  ): Promise<LeaveRequestEntity> {
    const leaveRequest = await this.leaveRequestRepository.findOne({
      where: { id: leaveRequestId, tenantId },
    });

    if (!leaveRequest) {
      throw new LeaveRequestNotFoundException();
    }

    if (leaveRequest.status !== LeaveStatus.PENDING) {
      throw new LeaveRequestNotPendingException();
    }

    leaveRequest.status = LeaveStatus.REJECTED;
    leaveRequest.rejectedBy = rejectedBy;
    leaveRequest.rejectedAt = new Date();
    leaveRequest.rejectionReason = rejectionReason;

    return this.leaveRequestRepository.save(leaveRequest);
  }

  async getLeaveRequest(
    tenantId: string,
    leaveRequestId: string,
  ): Promise<LeaveRequestEntity> {
    const leaveRequest = await this.leaveRequestRepository.findOne({
      where: { id: leaveRequestId, tenantId },
    });

    if (!leaveRequest) {
      throw new LeaveRequestNotFoundException();
    }

    return leaveRequest;
  }

  async listLeaveRequests(
    tenantId: string,
    query: ListLeaveRequestsQueryDto,
  ): Promise<LeaveRequestEntity[]> {
    const queryBuilder = this.leaveRequestRepository
      .createQueryBuilder('lr')
      .where('lr.tenantId = :tenantId', { tenantId });

    if (query.status) {
      queryBuilder.andWhere('lr.status = :status', { status: query.status });
    }

    if (query.employeeId) {
      queryBuilder.andWhere('lr.employeeId = :employeeId', {
        employeeId: query.employeeId,
      });
    }

    return queryBuilder
      .orderBy('lr.createdAt', 'DESC')
      .getMany();
  }

  private validateDateRange(startDate: string, endDate: string): void {
    const start = new Date(startDate);
    const end = new Date(endDate);

    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(0, 0, 0, 0);

    if (end.getTime() < start.getTime()) {
      throw new InvalidLeaveRangeException(
        'End date must be on or after start date',
      );
    }

    if (isDateInPast(endDate)) {
      throw new InvalidLeaveRangeException(
        'Leave cannot be submitted for dates entirely in the past',
      );
    }
  }

  private validateReasonRequirement(
    leaveType: LeaveType,
    reason?: string,
  ): void {
    if (leaveType === LeaveType.ANNUAL) {
      return;
    }

    if (!reason || reason.trim().length === 0) {
      throw new InvalidReasonException(
        `Reason is required for ${leaveType} leave`,
      );
    }

    if (leaveType === LeaveType.SICK) {
      const daysEstimate = 1;
      if (daysEstimate > 3 && reason.length < 20) {
        if (reason.length < 20) {
          throw new InvalidReasonException(
            'Reason must be at least 20 characters for SICK leave longer than 3 days',
          );
        }
      }
    }
  }

  private async checkOverlappingLeaveRequests(
    tenantId: string,
    employeeId: string,
    startDate: string,
    endDate: string,
  ): Promise<void> {
    const overlappingRequests = await this.leaveRequestRepository.find({
      where: {
        tenantId,
        employeeId,
        status: LeaveStatus.PENDING,
      },
    });

    const rejectedRequests = await this.leaveRequestRepository.find({
      where: {
        tenantId,
        employeeId,
        status: LeaveStatus.APPROVED,
      },
    });

    const allToCheck = [...overlappingRequests, ...rejectedRequests];

    for (const existing of allToCheck) {
      if (datesOverlap(startDate, endDate, existing.startDate, existing.endDate)) {
        throw new OverlappingLeaveException(
          `Employee has overlapping ${existing.status} leave request from ${existing.startDate} to ${existing.endDate}`,
        );
      }
    }
  }
}
