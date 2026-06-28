import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Headers,
  HttpCode,
  HttpStatus,
  UseFilters,
} from '@nestjs/common';
import { LeaveRequestService } from '../services/leave-request.service';
import {
  SubmitLeaveRequestDto,
  RejectLeaveRequestDto,
  ListLeaveRequestsQueryDto,
  LeaveRequestResponseDto,
} from '../dtos/leave-request.dto';
import { LeaveRequestEntity, LeaveType } from '../entities/leave-request.entity';
import { InvalidReasonException } from '../exceptions/domain.exceptions';
import { DomainExceptionFilter } from '../exceptions/http-exception.filter';

@Controller('leave-requests')
@UseFilters(DomainExceptionFilter)
export class LeaveRequestController {
  constructor(private readonly leaveRequestService: LeaveRequestService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async submitLeaveRequest(
    @Body() dto: SubmitLeaveRequestDto,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
  ): Promise<LeaveRequestResponseDto> {
    this.validateSickLeaveReason(dto.leaveType, dto.startDate, dto.endDate, dto.reason);

    const leaveRequest = await this.leaveRequestService.submitLeaveRequest(
      tenantId,
      dto,
    );

    return this.mapToResponseDto(leaveRequest);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approveLeaveRequest(
    @Param('id') leaveRequestId: string,
    @Headers('x-approver-id') approverId: string,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
  ): Promise<LeaveRequestResponseDto> {
    const leaveRequest = await this.leaveRequestService.approveLeaveRequest(
      tenantId,
      leaveRequestId,
      approverId,
    );

    return this.mapToResponseDto(leaveRequest);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  async rejectLeaveRequest(
    @Param('id') leaveRequestId: string,
    @Body() dto: RejectLeaveRequestDto,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
    @Headers('x-rejector-id') rejectorId: string = 'admin-001',
  ): Promise<LeaveRequestResponseDto> {
    const leaveRequest = await this.leaveRequestService.rejectLeaveRequest(
      tenantId,
      leaveRequestId,
      rejectorId,
      dto.comment,
    );

    return this.mapToResponseDto(leaveRequest);
  }

  @Get()
  async listLeaveRequests(
    @Query() query: ListLeaveRequestsQueryDto,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
  ): Promise<LeaveRequestResponseDto[]> {
    const leaveRequests = await this.leaveRequestService.listLeaveRequests(
      tenantId,
      query,
    );

    return leaveRequests.map((lr) => this.mapToResponseDto(lr));
  }

  @Get(':id')
  async getLeaveRequest(
    @Param('id') leaveRequestId: string,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
  ): Promise<LeaveRequestResponseDto> {
    const leaveRequest = await this.leaveRequestService.getLeaveRequest(
      tenantId,
      leaveRequestId,
    );

    return this.mapToResponseDto(leaveRequest);
  }

  private mapToResponseDto(entity: LeaveRequestEntity): LeaveRequestResponseDto {
    return {
      id: entity.id,
      employeeId: entity.employeeId,
      leaveType: entity.leaveType,
      startDate: entity.startDate,
      endDate: entity.endDate,
      daysRequested: entity.daysRequested,
      reason: entity.reason,
      status: entity.status,
      approvedBy: entity.approvedBy,
      approvedAt: entity.approvedAt,
      rejectedBy: entity.rejectedBy,
      rejectedAt: entity.rejectedAt,
      rejectionReason: entity.rejectionReason,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private validateSickLeaveReason(
    leaveType: LeaveType,
    startDate: string,
    endDate: string,
    reason?: string,
  ): void {
    if (leaveType !== LeaveType.SICK) {
      return;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(0, 0, 0, 0);

    const daysRequested = Math.ceil(
      (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    ) + 1;

    if (daysRequested > 3 && (!reason || reason.length < 20)) {
      throw new InvalidReasonException(
        'SICK leave longer than 3 days requires a reason of at least 20 characters',
      );
    }
  }
}
