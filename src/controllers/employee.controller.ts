import { Controller, Get, Param, Headers, UseFilters } from '@nestjs/common';
import { EmployeeService } from '../services/employee.service';
import { LeaveBalanceResponseDto } from '../dtos/leave-request.dto';
import { DomainExceptionFilter } from '../exceptions/http-exception.filter';

@Controller('employees')
@UseFilters(DomainExceptionFilter)
export class EmployeeController {
  constructor(private readonly employeeService: EmployeeService) {}

  @Get(':employeeId/leave-balance')
  async getLeaveBalance(
    @Param('employeeId') employeeId: string,
    @Headers('x-tenantid') tenantId: string = 'tenant-001',
  ): Promise<LeaveBalanceResponseDto> {
    const balance = await this.employeeService.getLeaveBalance(
      tenantId,
      employeeId,
    );

    return {
      employeeId,
      annualLeaveBalance: balance,
    };
  }
}
