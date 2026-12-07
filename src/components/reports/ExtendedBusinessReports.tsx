import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Briefcase,
  CalendarOff,
  Download,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Receipt,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateDDMMYYYY, formatINR, formatINRPlain, getTodayISO } from '../../utils/calculations';
import { exportReportToCSV, exportReportToExcel, exportReportToPDF } from '../../utils/exports';

export type ExtendedReportType =
  | 'leave_absenteeism'
  | 'advances_recovery'
  | 'operations_tasks'
  | 'expense_report'
  | 'safety_compliance';

interface Props {
  reportType: ExtendedReportType;
  onBack: () => void;
}

export const ExtendedBusinessReports: React.FC<Props> = ({ reportType, onBack }) => {
  const {
    employees,
    attendance,
    leaves,
    advances,
    workTasks,
    overtimeEntries,
    expenses,
    safetyRecords,
    settings,
    notify,
  } = useApp();

  const todayISO = getTodayISO();

  const dataset = useMemo(() => {
    if (reportType === 'leave_absenteeism') {
      const headers = ['Employee', 'Code', 'Absent Days', 'CL/SL/EL/Paid', 'Unpaid Leave', 'Pending Requests'];
      const rows = employees.map((emp) => {
        const empAtt = attendance.filter((a) => a.employeeId === emp.id);
        const absent = empAtt.filter((a) => a.status === 'absent').length;
        const paidLeaves = empAtt.filter(
          (a) =>
            a.status === 'paid_leave' ||
            a.status === 'casual_leave' ||
            a.status === 'sick_leave' ||
            a.status === 'earned_leave' ||
            a.status === 'medical_leave'
        ).length;
        const unpaid = empAtt.filter((a) => a.status === 'unpaid_leave').length;
        const pendingReqs = leaves.filter((l) => l.employeeId === emp.id && l.status === 'pending').length;
        return [emp.fullName, emp.employeeCode, absent, paidLeaves, unpaid, pendingReqs];
      });
      const totalAbsent = rows.reduce((s, r) => s + Number(r[2]), 0);
      const totalLeaves = rows.reduce((s, r) => s + Number(r[3]) + Number(r[4]), 0);
      return {
        title: 'Leave & Absenteeism Report',
        subtitle: 'Employee-wise leave consumption, absences & pending leave requests',
        icon: CalendarOff,
        kpis: [
          { label: 'Total Absent Days', value: String(totalAbsent), bg: 'bg-[#FFF0F3] text-[#BE123C]' },
          { label: 'Total Leave Days', value: String(totalLeaves), bg: 'bg-[#EEF5FF] text-[#1D4ED8]' },
          { label: 'Approved Requests', value: String(leaves.filter((l) => l.status === 'approved').length), bg: 'bg-[#E6FAEE] text-[#15803D]' },
          { label: 'Pending Approvals', value: String(leaves.filter((l) => l.status === 'pending').length), bg: 'bg-[#FFF7E6] text-[#B45309]' },
        ],
        headers,
        rows,
        fileName: `Leave_Absenteeism_Report_${todayISO}`,
      };
    }

    if (reportType === 'advances_recovery') {
      const headers = ['Employee', 'Date', 'Reason', 'Advance', 'Monthly Plan', 'Recovered', 'Outstanding', 'Status'];
      const rows = advances.map((a) => [
        a.employeeName,
        formatDateDDMMYYYY(a.advanceDate),
        a.reason || 'Salary Advance',
        formatINRPlain(a.amount),
        formatINRPlain(a.monthlyRecoveryAmount),
        formatINRPlain(a.recoveredAmount),
        formatINRPlain(a.outstandingBalance),
        a.status === 'settled' ? 'Completed' : 'Active',
      ]);
      const totalIssued = advances.reduce((s, a) => s + a.amount, 0);
      const totalRec = advances.reduce((s, a) => s + a.recoveredAmount, 0);
      const totalOut = advances.reduce((s, a) => s + a.outstandingBalance, 0);
      return {
        title: 'Advance & Recovery Report',
        subtitle: 'Complete ledger of advances issued, recovered & outstanding balances',
        icon: HandCoins,
        kpis: [
          { label: 'Total Issued', value: formatINR(totalIssued), bg: 'bg-[#EEF5FF] text-[#1D4ED8]' },
          { label: 'Total Recovered', value: formatINR(totalRec), bg: 'bg-[#E6FAEE] text-[#15803D]' },
          { label: 'Outstanding', value: formatINR(totalOut), bg: 'bg-[#FFF0F3] text-[#BE123C]' },
          { label: 'Active Advances', value: String(advances.filter((a) => a.status === 'active').length), bg: 'bg-[#FFF7E6] text-[#B45309]' },
        ],
        headers,
        rows,
        fileName: `Advance_Recovery_Report_${todayISO}`,
      };
    }

    if (reportType === 'operations_tasks') {
      const headers = ['Task ID', 'Date', 'Title', 'Category', 'Assigned Staff', 'Priority', 'Status', 'Verified By'];
      const rows = workTasks.map((t) => [
        t.taskCode,
        formatDateDDMMYYYY(t.date),
        t.title,
        t.category.replace('_', ' '),
        t.assignedEmployeeNames.join(', '),
        t.priority.toUpperCase(),
        t.status.replace('_', ' ').toUpperCase(),
        t.verifiedBy || '-',
      ]);
      const completed = workTasks.filter((t) => t.status === 'completed' || t.status === 'verified').length;
      const pending = workTasks.filter((t) => t.status === 'assigned' || t.status === 'in_progress').length;
      const approvedOtHours = overtimeEntries
        .filter((o) => o.status === 'approved')
        .reduce((s, o) => s + o.additionalHours, 0);
      return {
        title: 'Operations & Daily Tasks Report',
        subtitle: 'Assigned, completed, pending duties & approved extra duty hours',
        icon: Briefcase,
        kpis: [
          { label: 'Total Tasks', value: String(workTasks.length), bg: 'bg-[#EEF5FF] text-[#1D4ED8]' },
          { label: 'Completed / Verified', value: String(completed), bg: 'bg-[#E6FAEE] text-[#15803D]' },
          { label: 'Pending / In Progress', value: String(pending), bg: 'bg-[#FFF7E6] text-[#B45309]' },
          { label: 'Approved Extra Duty', value: `${Math.round(approvedOtHours * 10) / 10} hrs`, bg: 'bg-[#F5EEFF] text-[#7C3AED]' },
        ],
        headers,
        rows,
        fileName: `Operations_Tasks_Report_${todayISO}`,
      };
    }

    if (reportType === 'expense_report') {
      const headers = ['Claim ID', 'Scope', 'Employee', 'Date', 'Category', 'Amount', 'Status', 'Paid Method'];
      const rows = expenses.map((e) => [
        e.claimCode,
        e.expenseScope,
        e.employeeName,
        formatDateDDMMYYYY(e.expenseDate),
        e.category.toUpperCase(),
        formatINRPlain(e.amount),
        e.status.replace('_', ' ').toUpperCase(),
        e.reimbursementMethod || '-',
      ]);
      const total = expenses.filter((e) => e.status !== 'rejected').reduce((s, e) => s + e.amount, 0);
      const pending = expenses
        .filter((e) => e.status === 'submitted' || e.status === 'under_review' || e.status === 'payment_pending' || e.status === 'approved')
        .reduce((s, e) => s + e.amount, 0);
      const paid = expenses.filter((e) => e.status === 'reimbursed').reduce((s, e) => s + e.amount, 0);
      return {
        title: 'Expense & Reimbursement Report',
        subtitle: 'Employee claims, business expenses, pending approvals & reimbursements',
        icon: Receipt,
        kpis: [
          { label: 'Total Claimed', value: formatINR(total), bg: 'bg-[#EEF5FF] text-[#1D4ED8]' },
          { label: 'Pending Payout', value: formatINR(pending), bg: 'bg-[#FFF7E6] text-[#B45309]' },
          { label: 'Reimbursed', value: formatINR(paid), bg: 'bg-[#E6FAEE] text-[#15803D]' },
          { label: 'Total Claims', value: String(expenses.length), bg: 'bg-[#F5EEFF] text-[#7C3AED]' },
        ],
        headers,
        rows,
        fileName: `Expense_Reimbursement_Report_${todayISO}`,
      };
    }

    // safety_compliance
    const headers = ['Type', 'Employee', 'Title', 'Category', 'Date', 'Renewal / Replace', 'Status', 'Acknowledged'];
    const rows = safetyRecords.map((r) => [
      r.recordType.toUpperCase(),
      r.employeeName,
      r.title,
      r.category,
      formatDateDDMMYYYY(r.date),
      r.expiryOrReplacementDate ? formatDateDDMMYYYY(r.expiryOrReplacementDate) : '-',
      r.status.toUpperCase(),
      r.acknowledgedByEmployee ? 'Yes' : 'No',
    ]);
    return {
      title: 'Safety & Compliance Report',
      subtitle: 'Safety training completion, PPE issue register & workplace incidents',
      icon: ShieldAlert,
      kpis: [
        { label: 'Training Logs', value: String(safetyRecords.filter((r) => r.recordType === 'training').length), bg: 'bg-[#EEF5FF] text-[#1D4ED8]' },
        { label: 'PPE Issued', value: String(safetyRecords.filter((r) => r.recordType === 'ppe').length), bg: 'bg-[#E6FAEE] text-[#15803D]' },
        { label: 'Open Incidents', value: String(safetyRecords.filter((r) => r.recordType === 'incident' && r.status !== 'resolved').length), bg: 'bg-[#FFF0F3] text-[#BE123C]' },
        { label: 'Acknowledged', value: String(safetyRecords.filter((r) => r.acknowledgedByEmployee).length), bg: 'bg-[#FFF7E6] text-[#B45309]' },
      ],
      headers,
      rows,
      fileName: `Safety_Compliance_Report_${todayISO}`,
    };
  }, [reportType, employees, attendance, leaves, advances, workTasks, overtimeEntries, expenses, safetyRecords, todayISO]);

  const Icon = dataset.icon;

  return (
    <div className="space-y-4 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white truncate flex items-center gap-2">
              <Icon className="w-5 h-5 text-[#1A85FF] shrink-0" />
              {dataset.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{dataset.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              exportReportToPDF({
                title: dataset.title,
                subtitle: dataset.subtitle,
                businessName: settings.businessName,
                headers: dataset.headers,
                rows: dataset.rows,
                fileName: dataset.fileName,
              });
              notify(`${dataset.title} exported as PDF.`, 'success');
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#0062E6] text-white text-xs font-bold"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportReportToExcel({
                sheetName: dataset.title.slice(0, 28),
                headers: dataset.headers,
                rows: dataset.rows,
                fileName: dataset.fileName,
              });
              notify(`${dataset.title} exported as Excel.`, 'success');
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              exportReportToCSV({
                headers: dataset.headers,
                rows: dataset.rows,
                fileName: dataset.fileName,
              });
              notify(`${dataset.title} exported as CSV.`, 'success');
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {dataset.kpis.map((k) => (
          <div key={k.label} className={`rounded-2xl p-3.5 border border-slate-200/50 dark:border-slate-800 ${k.bg}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{k.label}</div>
            <div className="font-display font-extrabold text-lg sm:text-xl mt-1 tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Data Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
        {dataset.rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No records available for this report yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  {dataset.headers.map((h) => (
                    <th key={h} className="px-4 py-3 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dataset.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-4 py-3 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
