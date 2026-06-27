import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmployeeEntity } from './entities/employee.entity';
import { LeaveRequestEntity } from './entities/leave-request.entity';
import { LeaveBalanceAuditEntity } from './entities/leave-balance-audit.entity';
import { LeaveRequestController } from './controllers/leave-request.controller';
import { EmployeeController } from './controllers/employee.controller';
import { LeaveRequestService } from './services/leave-request.service';
import { EmployeeService } from './services/employee.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'password',
      database: process.env.DB_NAME || 'leave_api',
      entities: [EmployeeEntity, LeaveRequestEntity, LeaveBalanceAuditEntity],
      synchronize: process.env.DB_SYNCHRONIZE === 'true',
      logging: process.env.DB_LOGGING === 'true',
    }),
    TypeOrmModule.forFeature([
      EmployeeEntity,
      LeaveRequestEntity,
      LeaveBalanceAuditEntity,
    ]),
  ],
  controllers: [LeaveRequestController, EmployeeController],
  providers: [LeaveRequestService, EmployeeService],
})
export class AppModule {}
