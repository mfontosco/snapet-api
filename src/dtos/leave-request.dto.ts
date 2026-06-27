import {
  IsString,
  IsEnum,
  IsDateString,
  IsOptional,
  MaxLength,
  MinLength,
  IsNotEmpty,
} from 'class-validator';
import { LeaveType, LeaveStatus } from '../entities/leave-request.entity';

export class SubmitLeaveRequestDto {
  @IsNotEmpty()
  @IsString()
  employeeId: string;

  @IsNotEmpty()
  @IsEnum(LeaveType)
  leaveType: LeaveType;

  @IsNotEmpty()
  @IsDateString()
  startDate: string;

  @IsNotEmpty()
  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ApproveLeaveRequestDto {
  // Approver ID comes from X-Approver-Id header
}

export class RejectLeaveRequestDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  comment: string;
}

export class ListLeaveRequestsQueryDto {
  @IsOptional()
  @IsEnum(LeaveStatus)
  status?: LeaveStatus;

  @IsOptional()
  @IsString()
  employeeId?: string;
}

export class LeaveRequestResponseDto {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysRequested: number;
  reason?: string;
  status: LeaveStatus;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export class LeaveBalanceResponseDto {
  employeeId: string;
  annualLeaveBalance: number;
}
