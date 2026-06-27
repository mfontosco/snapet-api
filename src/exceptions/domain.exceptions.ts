export class DomainException extends Error {
  constructor(
    public message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidLeaveRangeException extends DomainException {
  constructor(message: string = 'Invalid leave date range') {
    super(message, 400);
  }
}

export class OverlappingLeaveException extends DomainException {
  constructor(message: string = 'Employee has overlapping leave requests') {
    super(message, 409);
  }
}

export class InsufficientLeaveBalanceException extends DomainException {
  constructor(message: string = 'Insufficient leave balance') {
    super(message, 422);
  }
}

export class LeaveRequestNotPendingException extends DomainException {
  constructor(message: string = 'Leave request is not in PENDING status') {
    super(message, 409);
  }
}

export class LeaveRequestNotFoundException extends DomainException {
  constructor(message: string = 'Leave request not found') {
    super(message, 404);
  }
}

export class InvalidReasonException extends DomainException {
  constructor(message: string = 'Invalid or missing reason for leave type') {
    super(message, 400);
  }
}

export class EmployeeNotFoundException extends DomainException {
  constructor(message: string = 'Employee not found') {
    super(message, 404);
  }
}
