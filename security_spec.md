# Security Specification — JAIN ATTENDANCE & PAYROLL

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is denied (`allow read, write: if false`).
2. **Verified Identity Mandate**: All reads and writes require an authenticated user with `request.auth.token.email_verified == true`.
3. **RBAC Isolation**:
   - `SUPER_ADMIN` (including bootstrapped `nitin7170@gmail.com`) has complete access across all collections and is the ONLY role permitted to manage `/admins` and `/adminInvites` or update `/settings`.
   - `HR_ADMIN` can manage `/employees`, `/attendance`, `/attendanceCorrections`, and `/leaves`.
   - `ACCOUNTS_ADMIN` can manage `/payrolls` and `/advances` and read `/employees`, `/attendance`, `/leaves`.
   - `ATTENDANCE_ADMIN` can manage `/attendance` and `/attendanceCorrections`.
   - `EMPLOYEE` can ONLY read their own `/employees` record, read/self-checkin their own `/attendance`, create/read their own `/attendanceCorrections` and `/leaves`, and read their own `/payrolls` and `/advances`.
4. **No Self-Assigned Privilege Escalation**: Users cannot create or update `/admins/{uid}` with elevated roles unless they are `SUPER_ADMIN`.
5. **PII Isolation**: `/employees` (mobile, address, bank details, salary) is strictly readable only by authorized admins or the employee whose `employeeUid == request.auth.uid`.
6. **Immutable Audit Trail**: `/auditLogs` is append-only; `update` and `delete` are permanently denied for all roles.
7. **Terminal State Locking**: Once a `/payrolls` document reaches `status == 'paid'` or a `/leaves` / `/attendanceCorrections` document reaches `approved` / `rejected`, non-super-admins cannot alter it.
8. **Strict Key & Size Enforcement**: Every create enforces `hasAll` + `hasOnly`, every string enforces `.size() <= MAX`, every array enforces `.size() <= MAX`, and `createdAt`/`updatedAt` must equal `request.time`.
9. **Cost-Safe List Queries**: `allow list` rules strictly evaluate `resource.data` against `request.auth` (`isBootstrappedSuperAdmin()`, `resource.data.employeeUid == request.auth.uid`, or `request.auth.token.email in resource.data.adminEmails`) without `get()`/`exists()` O(n) reads.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Email Spoofing**: Request with `email: 'nitin7170@gmail.com'` and `email_verified: false` attempting to read `/employees`.
2. **Privilege Escalation**: Non-admin employee attempting to write `/admins/{theirUid}` with `role: 'SUPER_ADMIN'`.
3. **Shadow Field Injection**: HR Admin creating an `/employees` document containing an extra ghost field `isSuperUser: true`.
4. **ID Poisoning**: Creating `/employees` with a 200-char or regex-violating ID `../../admin`.
5. **PII Cross-Read**: Employee A attempting `get` on Employee B's `/employees/EMP-002` document containing bank details.
6. **Blanket List Scraping**: Employee attempting to list `/payrolls` without filtering to `employeeUid == request.auth.uid`.
7. **Unauthorized Payroll Tampering**: `ATTENDANCE_ADMIN` attempting to update `/payrolls/EMP-001_2026-11` `netSalary`.
8. **Terminal State Violation**: `ACCOUNTS_ADMIN` attempting to edit a `paid` payroll record's `netSalary` after payment lock.
9. **Client Timestamp Forgery**: Writing an attendance record with a backdated client `createdAt` instead of `request.time`.
10. **Audit Log Erasure**: Even `SUPER_ADMIN` attempting `delete` or `update` on `/auditLogs/{logId}`.
11. **Value Poisoning**: Employee attempting to approve their own `/leaves/{leaveId}` by modifying `status` from `pending` to `approved`.
12. **Resource Exhaustion (DoW)**: Submitting a 50KB `reason` string in `/leaves/{leaveId}` exceeding `maxLength: 400`.
