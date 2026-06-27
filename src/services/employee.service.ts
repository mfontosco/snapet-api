import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmployeeEntity } from '../entities/employee.entity';
import { EmployeeNotFoundException } from '../exceptions/domain.exceptions';

@Injectable()
export class EmployeeService {
  constructor(
    @InjectRepository(EmployeeEntity)
    private employeeRepository: Repository<EmployeeEntity>,
  ) {}

  async getEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeEntity> {
    const employee = await this.employeeRepository.findOne({
      where: { tenantId, employeeId },
    });

    if (!employee) {
      throw new EmployeeNotFoundException(
        `Employee ${employeeId} not found`,
      );
    }

    return employee;
  }

  async getLeaveBalance(
    tenantId: string,
    employeeId: string,
  ): Promise<number> {
    const employee = await this.getEmployee(tenantId, employeeId);
    return employee.annualLeaveBalance;
  }

  async createOrGetEmployee(
    tenantId: string,
    employeeId: string,
    name: string,
    annualLeaveBalance: number = 20,
  ): Promise<EmployeeEntity> {
    let employee = await this.employeeRepository.findOne({
      where: { tenantId, employeeId },
    });

    if (!employee) {
      employee = this.employeeRepository.create({
        tenantId,
        employeeId,
        name,
        annualLeaveBalance,
      });
      await this.employeeRepository.save(employee);
    }

    return employee;
  }
}
