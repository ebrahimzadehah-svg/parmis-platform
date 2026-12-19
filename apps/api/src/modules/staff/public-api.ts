/* Public API of staff services (ADR-056): the leave register, for the HR module's later steps (attendance, balances) */
export { LeaveService, type LeaveEntry } from './application/leave.service';
export { EmployeeService, type Employee } from './application/employee.service';
export { BalanceService, type BalanceLine, type PolicyView } from './application/balance.service';
/* ADR-087 (J-0): who holds which position, when. Payroll and cost reporting read between()/asOf() and keep no copy. */
export { PositionService as AssignmentReader, type AssignmentSegment, type Classification } from './application/positions.service';
/* F-070: the personnel file */
export { PersonnelService } from './application/personnel.service';
