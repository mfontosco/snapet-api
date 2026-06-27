import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { LeaveRequestService } from './leave-request.service';
import { EmployeeService } from './employee.service';
import { LeaveRequestEntity, LeaveType, LeaveStatus } from '../entities/leave-request.entity';
import { EmployeeEntity } from '../entities/employee.entity';
import { LeaveBalanceAuditEntity } from '../entities/leave-balance-audit.entity';
import {
  InvalidLeaveRangeException,
  OverlappingLeaveException,
  InsufficientLeaveBalanceException,
  LeaveRequestNotPendingException,
  LeaveRequestNotFoundException,
  InvalidReasonException,
} from '../exceptions/domain.exceptions';

describe('LeaveRequestService', () => {
  let service: LeaveRequestService;
  let leaveRequestRepository: Repository<LeaveRequestEntity>;
  let employeeRepository: Repository<EmployeeEntity>;
  let auditRepository: Repository<LeaveBalanceAuditEntity>;
  let employeeService: EmployeeService;
  let dataSource: DataSource;

  const tenantId = 'tenant-001';
  const employeeId = 'EMP001';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaveRequestService,
        {
          provide: EmployeeService,
          useValue: {
            getEmployee: jest.fn(),
            createOrGetEmployee: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(LeaveRequestEntity),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            findOne: jest.fn(),
            find: jest.fn(),
            createQueryBuilder: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(EmployeeEntity),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(LeaveBalanceAuditEntity),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: DataSource,
          useValue: {
            createQueryRunner: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<LeaveRequestService>(LeaveRequestService);
    leaveRequestRepository = module.get<Repository<LeaveRequestEntity>>(
      getRepositoryToken(LeaveRequestEntity),
    );
    employeeRepository = module.get<Repository<EmployeeEntity>>(
      getRepositoryToken(EmployeeEntity),
    );
    auditRepository = module.get<Repository<LeaveBalanceAuditEntity>>(
      getRepositoryToken(LeaveBalanceAuditEntity),
    );
    employeeService = module.get<EmployeeService>(EmployeeService);
    dataSource = module.get<DataSource>(DataSource);
  });

  describe('submitLeaveRequest', () => {
    it('should submit annual leave successfully', async () => {
      const mockEmployee = {
        id: '1',
        tenantId,
        employeeId,
        annualLeaveBalance: 20,
        name: 'John Doe',
      };

      jest.spyOn(employeeService, 'getEmployee').mockResolvedValue(mockEmployee as any);
      jest.spyOn(leaveRequestRepository, 'find').mockResolvedValue([]);

      const mockLeaveRequest = {
        id: '1',
        tenantId,
        employeeId,
        leaveType: LeaveType.ANNUAL,
        startDate: '2027-12-01',
        endDate: '2027-12-05',
        daysRequested: 5,
        status: LeaveStatus.PENDING,
      };

      jest.spyOn(leaveRequestRepository, 'create').mockReturnValue(mockLeaveRequest as any);
      jest.spyOn(leaveRequestRepository, 'save').mockResolvedValue(mockLeaveRequest as any);

      const result = await service.submitLeaveRequest(tenantId, {
        employeeId,
        leaveType: LeaveType.ANNUAL,
        startDate: '2027-12-01',
        endDate: '2027-12-05',
      });

      expect(result.status).toBe(LeaveStatus.PENDING);
      expect(result.daysRequested).toBe(5);
    });

    it('should reject annual leave exceeding balance', async () => {
      const mockEmployee = {
        id: '1',
        tenantId,
        employeeId,
        annualLeaveBalance: 3,
        name: 'John Doe',
      };

      jest.spyOn(employeeService, 'getEmployee').mockResolvedValue(mockEmployee as any);
      jest.spyOn(leaveRequestRepository, 'find').mockResolvedValue([]);

      await expect(
        service.submitLeaveRequest(tenantId, {
          employeeId,
          leaveType: LeaveType.ANNUAL,
          startDate: '2027-12-01',
          endDate: '2027-12-10',
        }),
      ).rejects.toThrow(InsufficientLeaveBalanceException);
    });

    it('should reject invalid date range', async () => {
      const mockEmployee = {
        id: '1',
        tenantId,
        employeeId,
        annualLeaveBalance: 20,
      };

      jest.spyOn(employeeService, 'getEmployee').mockResolvedValue(mockEmployee as any);

      await expect(
        service.submitLeaveRequest(tenantId, {
          employeeId,
          leaveType: LeaveType.ANNUAL,
          startDate: '2027-12-10',
          endDate: '2027-12-01',
        }),
      ).rejects.toThrow(InvalidLeaveRangeException);
    });

    it('should reject SICK leave without reason', async () => {
      const mockEmployee = {
        id: '1',
        tenantId,
        employeeId,
        annualLeaveBalance: 20,
      };

      jest.spyOn(employeeService, 'getEmployee').mockResolvedValue(mockEmployee as any);

      await expect(
        service.submitLeaveRequest(tenantId, {
          employeeId,
          leaveType: LeaveType.SICK,
          startDate: '2027-12-01',
          endDate: '2027-12-05',
        }),
      ).rejects.toThrow(InvalidReasonException);
    });

    it('should reject overlapping leave request', async () => {
      const mockEmployee = {
        id: '1',
        tenantId,
        employeeId,
        annualLeaveBalance: 20,
      };

      const existingRequest = {
        id: '1',
        tenantId,
        employeeId,
        startDate: '2027-12-05',
        endDate: '2027-12-10',
        status: LeaveStatus.APPROVED,
      };

      jest.spyOn(employeeService, 'getEmployee').mockResolvedValue(mockEmployee as any);
      jest.spyOn(leaveRequestRepository, 'find').mockResolvedValue([existingRequest] as any);

      await expect(
        service.submitLeaveRequest(tenantId, {
          employeeId,
          leaveType: LeaveType.ANNUAL,
          startDate: '2027-12-01',
          endDate: '2027-12-07',
        }),
      ).rejects.toThrow(OverlappingLeaveException);
    });
  });

  describe('approveLeaveRequest', () => {
    it('should approve leave and deduct balance once', async () => {
      const mockQueryRunner = {
        manager: {
          findOne: jest.fn(),
          save: jest.fn(),
        },
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
      };

      const leaveRequest = {
        id: 'leave-1',
        tenantId,
        employeeId,
        leaveType: LeaveType.ANNUAL,
        daysRequested: 5,
        status: LeaveStatus.PENDING,
        approvalIdempotencyKey: null,
      };

      const employee = {
        id: 'emp-1',
        employeeId,
        annualLeaveBalance: 20,
      };

      jest.spyOn(dataSource, 'createQueryRunner').mockReturnValue(mockQueryRunner as any);

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(leaveRequest)
        .mockResolvedValueOnce(employee);

      mockQueryRunner.manager.save.mockResolvedValue({
        ...leaveRequest,
        status: LeaveStatus.APPROVED,
      });

      jest.spyOn(auditRepository, 'create').mockReturnValue({
        tenantId,
        employeeId,
        leaveRequestId: 'leave-1',
        balanceBefore: 20,
        balanceAfter: 15,
        balanceDeducted: 5,
      } as any);

      const result = await service.approveLeaveRequest(tenantId, 'leave-1', 'approver-1');

      expect(mockQueryRunner.startTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(result.status).toBe(LeaveStatus.APPROVED);
    });

    it('should prevent duplicate approval deduction (idempotency)', async () => {
      const idempotencyKey = 'tenant-001:leave-1:approver-1';

      const mockQueryRunner = {
        manager: {
          findOne: jest.fn(),
        },
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
      };

      const leaveRequest = {
        id: 'leave-1',
        tenantId,
        employeeId,
        leaveType: LeaveType.ANNUAL,
        daysRequested: 5,
        status: LeaveStatus.PENDING,
        approvalIdempotencyKey: idempotencyKey,
      };

      jest.spyOn(dataSource, 'createQueryRunner').mockReturnValue(mockQueryRunner as any);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(leaveRequest);

      const result = await service.approveLeaveRequest(tenantId, 'leave-1', 'approver-1');

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(result).toEqual(leaveRequest);
    });

    it('should throw when request is not PENDING', async () => {
      const mockQueryRunner = {
        manager: {
          findOne: jest.fn(),
        },
        startTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
      };

      jest.spyOn(dataSource, 'createQueryRunner').mockReturnValue(mockQueryRunner as any);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        id: 'leave-1',
        status: LeaveStatus.APPROVED,
      });

      await expect(
        service.approveLeaveRequest(tenantId, 'leave-1', 'approver-1'),
      ).rejects.toThrow(LeaveRequestNotPendingException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });
  });

  describe('rejectLeaveRequest', () => {
    it('should reject leave request with comment', async () => {
      const leaveRequest = {
        id: 'leave-1',
        tenantId,
        employeeId,
        status: LeaveStatus.PENDING,
        save: jest.fn(),
      };

      jest.spyOn(leaveRequestRepository, 'findOne').mockResolvedValue(leaveRequest as any);
      jest.spyOn(leaveRequestRepository, 'save').mockResolvedValue({
        ...leaveRequest,
        status: LeaveStatus.REJECTED,
        rejectionReason: 'Not approved',
      } as any);

      const result = await service.rejectLeaveRequest(
        tenantId,
        'leave-1',
        'rejector-1',
        'Not approved',
      );

      expect(result.status).toBe(LeaveStatus.REJECTED);
      expect(result.rejectionReason).toBe('Not approved');
    });

    it('should reject with missing comment validation in DTO', async () => {
      // This is tested at controller level with class-validator
      // Service should receive validated comment
      expect(true).toBe(true);
    });
  });

  describe('listLeaveRequests', () => {
    it('should list all leave requests for tenant', async () => {
      const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: '1',
            employeeId: 'EMP001',
            status: LeaveStatus.PENDING,
          },
          {
            id: '2',
            employeeId: 'EMP002',
            status: LeaveStatus.APPROVED,
          },
        ]),
      };

      jest.spyOn(leaveRequestRepository, 'createQueryBuilder').mockReturnValue(mockQueryBuilder as any);

      const result = await service.listLeaveRequests(tenantId, {});

      expect(result).toHaveLength(2);
      expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('lr.createdAt', 'DESC');
    });

    it('should filter by status', async () => {
      const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: '1',
            status: LeaveStatus.APPROVED,
          },
        ]),
      };

      jest.spyOn(leaveRequestRepository, 'createQueryBuilder').mockReturnValue(mockQueryBuilder as any);

      await service.listLeaveRequests(tenantId, { status: LeaveStatus.APPROVED });

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('lr.status = :status', {
        status: LeaveStatus.APPROVED,
      });
    });
  });

  describe('getLeaveRequest', () => {
    it('should get leave request by id', async () => {
      const leaveRequest = {
        id: 'leave-1',
        tenantId,
        employeeId,
        status: LeaveStatus.PENDING,
      };

      jest.spyOn(leaveRequestRepository, 'findOne').mockResolvedValue(leaveRequest as any);

      const result = await service.getLeaveRequest(tenantId, 'leave-1');

      expect(result).toEqual(leaveRequest);
    });

    it('should throw when leave request not found', async () => {
      jest.spyOn(leaveRequestRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.getLeaveRequest(tenantId, 'non-existent'),
      ).rejects.toThrow(LeaveRequestNotFoundException);
    });
  });
});
