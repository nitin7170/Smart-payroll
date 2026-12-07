import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  MessageSquare,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  DailyWorkTask,
  WorkTaskCategory,
  WorkTaskPriority,
  WorkTaskStatus,
} from '../types/models';
import { formatDateDDMMYYYY, getCurrentTimeHHMM, getTodayISO } from '../utils/calculations';
import { exportReportToCSV } from '../utils/exports';

const TASK_CATEGORIES: { value: WorkTaskCategory; label: string }[] = [
  { value: 'loading', label: 'Loading' },
  { value: 'unloading', label: 'Unloading' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'fire_extinguisher', label: 'Fire Extinguisher Work' },
  { value: 'office', label: 'Office Work' },
  { value: 'cleaning', label: 'Cleaning' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'general', label: 'General Duties' },
  { value: 'other', label: 'Other' },
];

const PRIORITIES: WorkTaskPriority[] = ['low', 'medium', 'high', 'urgent'];

function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const DailyWorkView: React.FC = () => {
  const {
    employees,
    workTasks,
    currentUserProfile,
    role,
    can,
    saveWorkTask,
    deleteWorkTask,
    getAdminEmailsList,
    notify,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const canDelete = can('delete_records');
  const todayISO = getTodayISO();

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const ownEmployee = useMemo(
    () =>
      activeEmployees.find(
        (e) => e.id === currentUserProfile?.employeeId || e.employeeUid === currentUserProfile?.uid
      ),
    [activeEmployees, currentUserProfile]
  );

  const [dateFilter, setDateFilter] = useState<string>(todayISO);
  const [showAllDates, setShowAllDates] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | WorkTaskStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | WorkTaskCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<DailyWorkTask | null>(null);
  const [detailTask, setDetailTask] = useState<DailyWorkTask | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [taskDate, setTaskDate] = useState(todayISO);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [category, setCategory] = useState<WorkTaskCategory>('general');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [expectedCompletion, setExpectedCompletion] = useState('17:00');
  const [supervisor, setSupervisor] = useState(currentUserProfile?.displayName || 'Admin');
  const [priority, setPriority] = useState<WorkTaskPriority>('medium');
  const [remarks, setRemarks] = useState('');
  const [empUpdateRemark, setEmpUpdateRemark] = useState('');
  const [empClarification, setEmpClarification] = useState('');

  const scopedTasks = useMemo(() => {
    return workTasks.filter((t) => {
      if (!isAdmin && ownEmployee) {
        const assigned =
          t.employeeId === ownEmployee.id ||
          t.assignedEmployeeIds.includes(ownEmployee.id) ||
          (currentUserProfile?.uid ? t.assignedEmployeeUids.includes(currentUserProfile.uid) : false);
        if (!assigned) return false;
      }
      if (!showAllDates && t.date !== dateFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      return true;
    });
  }, [workTasks, isAdmin, ownEmployee, currentUserProfile, showAllDates, dateFilter, statusFilter, categoryFilter]);

  const summary = useMemo(() => {
    const todayTasks = workTasks.filter((t) => t.date === todayISO);
    return {
      pendingToday: todayTasks.filter((t) => t.status === 'assigned' || t.status === 'in_progress').length,
      completedToday: todayTasks.filter((t) => t.status === 'completed' || t.status === 'verified').length,
      verifiedTotal: workTasks.filter((t) => t.status === 'verified').length,
      urgentOpen: workTasks.filter((t) => t.priority === 'urgent' && t.status !== 'verified').length,
    };
  }, [workTasks, todayISO]);

  const openCreateModal = () => {
    setEditingTask(null);
    setTitle('');
    setTaskDate(todayISO);
    setSelectedEmpIds(activeEmployees[0] ? [activeEmployees[0].id] : []);
    setCategory('warehouse');
    setDescription('');
    setStartTime(getCurrentTimeHHMM());
    setExpectedCompletion('18:00');
    setSupervisor(currentUserProfile?.displayName || 'Admin');
    setPriority('medium');
    setRemarks('');
    setModalOpen(true);
  };

  const openEditModal = (t: DailyWorkTask) => {
    setEditingTask(t);
    setTitle(t.title);
    setTaskDate(t.date);
    setSelectedEmpIds(t.assignedEmployeeIds.length ? t.assignedEmployeeIds : t.employeeId ? [t.employeeId] : []);
    setCategory(t.category);
    setDescription(t.description);
    setStartTime(t.startTime);
    setExpectedCompletion(t.expectedCompletion);
    setSupervisor(t.supervisor);
    setPriority(t.priority);
    setRemarks(t.remarks);
    setModalOpen(true);
  };

  const toggleEmployeeSelection = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(0, 15)
    );
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || selectedEmpIds.length === 0) {
      notify('Enter a task title and assign at least one employee.', 'error');
      return;
    }

    const assignedEmps = activeEmployees.filter((emp) => selectedEmpIds.includes(emp.id));
    const primary = assignedEmps[0];
    const nowIso = new Date().toISOString();
    const actor = currentUserProfile?.displayName || 'Admin';

    if (editingTask) {
      const updated: DailyWorkTask = {
        ...editingTask,
        title: title.trim().slice(0, 160),
        date: taskDate,
        employeeId: primary?.id || '',
        employeeUid: primary?.employeeUid || '',
        assignedEmployeeIds: assignedEmps.map((e) => e.id),
        assignedEmployeeNames: assignedEmps.map((e) => e.fullName),
        assignedEmployeeUids: assignedEmps.map((e) => e.employeeUid).filter(Boolean),
        category,
        description: description.trim().slice(0, 600),
        startTime,
        expectedCompletion,
        supervisor: supervisor.trim().slice(0, 120),
        priority,
        remarks: remarks.trim().slice(0, 400),
        history: [
          ...editingTask.history.slice(-19),
          { at: nowIso, by: actor, note: 'Updated task assignment / deadline' },
        ],
      };
      await saveWorkTask(updated, false);
    } else {
      const nextNum = workTasks.length + 1;
      const newTask: DailyWorkTask = {
        id: `TASK_${Date.now()}`,
        taskCode: `TSK-${String(nextNum).padStart(3, '0')}`,
        title: title.trim().slice(0, 160),
        date: taskDate,
        employeeId: primary?.id || '',
        employeeUid: primary?.employeeUid || '',
        assignedEmployeeIds: assignedEmps.map((e) => e.id),
        assignedEmployeeNames: assignedEmps.map((e) => e.fullName),
        assignedEmployeeUids: assignedEmps.map((e) => e.employeeUid).filter(Boolean),
        category,
        description: description.trim().slice(0, 600),
        startTime,
        expectedCompletion,
        actualCompletion: '',
        supervisor: supervisor.trim().slice(0, 120),
        priority,
        status: 'assigned',
        acknowledgedByEmployee: false,
        remarks: remarks.trim().slice(0, 400),
        clarificationRequest: '',
        photoUrl: '',
        history: [{ at: nowIso, by: actor, note: `Assigned to ${assignedEmps.map((e) => e.fullName).join(', ')}` }],
        createdBy: actor,
        verifiedBy: '',
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveWorkTask(newTask, true);
    }
    setModalOpen(false);
  };

  const transitionTask = async (
    task: DailyWorkTask,
    updates: Partial<DailyWorkTask>,
    historyNote: string
  ) => {
    const actor = currentUserProfile?.displayName || 'User';
    const next: DailyWorkTask = {
      ...task,
      ...updates,
      history: [...task.history.slice(-19), { at: new Date().toISOString(), by: actor, note: historyNote }],
    };
    await saveWorkTask(next, false);
    if (detailTask?.id === task.id) setDetailTask(next);
  };

  const handlePhotoUpload = async (task: DailyWorkTask, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhoto(file);
      await transitionTask(task, { photoUrl: dataUrl }, 'Uploaded completion photo');
    } catch {
      notify('Could not process photo. Try a smaller image.', 'error');
    }
  };

  const handleExportTasks = () => {
    exportReportToCSV({
      fileName: `Jain_Daily_Work_Register_${todayISO}`,
      headers: ['Task ID', 'Date', 'Title', 'Category', 'Assigned To', 'Priority', 'Status', 'Expected', 'Actual', 'Verified By'],
      rows: scopedTasks.map((t) => [
        t.taskCode,
        t.date,
        t.title,
        t.category.replace('_', ' '),
        t.assignedEmployeeNames.join('; '),
        t.priority,
        t.status,
        t.expectedCompletion,
        t.actualCompletion || '—',
        t.verifiedBy || '—',
      ]),
    });
    notify('Daily Work Register exported to CSV.');
  };

  return (
    <div className="space-y-5">
      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFF4DB] dark:bg-amber-950/35 border border-amber-200/60 dark:border-amber-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">Pending Today</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-amber-950 dark:text-white">
            {summary.pendingToday}
          </div>
        </div>
        <div className="bg-[#DDF8E8] dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Completed Today</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-emerald-950 dark:text-white">
            {summary.completedToday}
          </div>
        </div>
        <div className="bg-[#E3F0FF] dark:bg-blue-950/35 border border-blue-200/60 dark:border-blue-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">Verified Tasks</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-blue-950 dark:text-white">
            {summary.verifiedTotal}
          </div>
        </div>
        <div className="bg-[#FFE8EC] dark:bg-rose-950/35 border border-rose-200/60 dark:border-rose-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">Urgent Open</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-rose-950 dark:text-white">
            {summary.urgentOpen}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllDates((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border ${
              showAllDates
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {showAllDates ? 'All Dates' : 'Filtered Date'}
          </button>
          {!showAllDates && (
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            />
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkTaskStatus)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="verified">Verified</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | WorkTaskCategory)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="all">All Categories</option>
            {TASK_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportTasks}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-blue-600" />
            Export CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold shadow-[0_4px_12px_rgba(0,98,230,0.28)]"
            >
              <Plus className="w-4 h-4" />
              Assign Duty
            </button>
          )}
        </div>
      </div>

      {/* Policy Notice */}
      <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
        Employee duty &amp; task register · Task durations are tracked for operational follow-up only and are never auto-added to payroll.
      </div>

      {/* Tasks List */}
      <div className="space-y-3">
        {scopedTasks.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-10 text-center">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <div className="font-display font-bold text-sm text-slate-700 dark:text-slate-200">
              No daily work duties found
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {isAdmin ? 'Tap "Assign Duty" to create and assign employee tasks.' : 'Tasks assigned to you will appear here.'}
            </p>
          </div>
        ) : (
          scopedTasks.map((task) => {
            const catLabel = TASK_CATEGORIES.find((c) => c.value === task.category)?.label || task.category;
            return (
              <div
                key={task.id}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{task.taskCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{catLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateDDMMYYYY(task.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-bold capitalize ${
                          task.priority === 'urgent'
                            ? 'text-rose-600'
                            : task.priority === 'high'
                            ? 'text-amber-600'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {task.priority} priority
                      </span>
                    </div>
                    <h4 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                      {task.title}
                    </h4>
                    {task.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-blue-600" />
                        {task.assignedEmployeeNames.join(', ') || 'Unassigned'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {task.startTime} → {task.expectedCompletion}
                        {task.actualCompletion ? ` (Done ${task.actualCompletion})` : ''}
                      </span>
                      {task.supervisor && <span>Supervisor: {task.supervisor}</span>}
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <span
                      className={`text-xs font-extrabold uppercase tracking-wide ${
                        task.status === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : task.status === 'completed'
                          ? 'text-blue-700 dark:text-blue-400'
                          : task.status === 'in_progress'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {task.status.replace('_', ' ')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.status === 'assigned' && !task.acknowledgedByEmployee && !isAdmin && (
                        <button
                          type="button"
                          onClick={() => void transitionTask(task, { acknowledgedByEmployee: true }, 'Acknowledged task')}
                          className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold"
                        >
                          Acknowledge
                        </button>
                      )}
                      {task.status === 'assigned' && (
                        <button
                          type="button"
                          onClick={() =>
                            void transitionTask(
                              task,
                              { status: 'in_progress', acknowledgedByEmployee: true },
                              'Started task'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start
                        </button>
                      )}
                      {(task.status === 'assigned' || task.status === 'in_progress') && (
                        <button
                          type="button"
                          onClick={() =>
                            void transitionTask(
                              task,
                              { status: 'completed', actualCompletion: getCurrentTimeHHMM() },
                              'Marked task completed'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Complete
                        </button>
                      )}
                      {task.status === 'completed' && isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            void transitionTask(
                              task,
                              { status: 'verified', verifiedBy: currentUserProfile?.displayName || 'Admin' },
                              'Verified completion'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTask(task);
                          setEmpUpdateRemark(task.remarks || '');
                          setEmpClarification(task.clarificationRequest || '');
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Details / Photo
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                          title="Edit / Reassign"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void deleteWorkTask(task.id)}
                          className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {task.clarificationRequest && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <span className="font-bold">Clarification Requested: </span>
                      {task.clarificationRequest}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveTask}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                {editingTask ? `Edit Task ${editingTask.taskCode}` : 'Assign Daily Work Duty'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Task Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Godown floor sweeping & safety check"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Work Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkTaskCategory)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {TASK_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as WorkTaskPriority)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm capitalize"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date</label>
                <input
                  type="date"
                  value={taskDate}
                  onChange={(e) => setTaskDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Deadline</label>
                <input
                  type="time"
                  value={expectedCompletion}
                  onChange={(e) => setExpectedCompletion(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                Assign Employee(s) ({selectedEmpIds.length} selected)
              </label>
              <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">
                {activeEmployees.map((emp) => {
                  const checked = selectedEmpIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        checked ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEmployeeSelection(emp.id)}
                        className="w-4 h-4 accent-[#0062E6] rounded"
                      />
                      <span className="truncate">{emp.fullName}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Supervisor</label>
              <input
                type="text"
                value={supervisor}
                onChange={(e) => setSupervisor(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Instructions / Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Work instructions and expected output..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
              >
                {editingTask ? 'Save Changes' : 'Assign Task'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Task Detail, Completion Photo & History Modal */}
      {detailTask && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailTask(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-mono font-bold text-blue-600">{detailTask.taskCode}</div>
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  {detailTask.title}
                </h3>
              </div>
              <button type="button" onClick={() => setDetailTask(null)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Remarks & Clarification */}
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Progress Remarks</label>
                <textarea
                  value={empUpdateRemark}
                  onChange={(e) => setEmpUpdateRemark(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Request Clarification (Optional)</label>
                <input
                  type="text"
                  value={empClarification}
                  onChange={(e) => setEmpClarification(e.target.value)}
                  placeholder="Ask supervisor for clarification..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void transitionTask(
                      detailTask,
                      { remarks: empUpdateRemark.trim().slice(0, 400), clarificationRequest: empClarification.trim().slice(0, 400) },
                      'Updated remarks / clarification'
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  Save Notes
                </button>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Camera className="w-4 h-4 text-blue-600" />
                  Upload Completion Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handlePhotoUpload(detailTask, e)}
                  />
                </label>
              </div>
            </div>

            {detailTask.photoUrl && (
              <div>
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Completion Proof Photo</div>
                <img
                  src={detailTask.photoUrl}
                  alt="Task completion proof"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-56 object-cover rounded-2xl border border-slate-200 dark:border-slate-700"
                />
              </div>
            )}

            {/* Task Audit History */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">Task History</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {detailTask.history.map((h, idx) => (
                  <div key={idx} className="text-xs text-slate-600 dark:text-slate-300 flex items-start justify-between gap-2">
                    <span>
                      <span className="font-semibold text-slate-900 dark:text-white">{h.by}</span>: {h.note}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {new Date(h.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
