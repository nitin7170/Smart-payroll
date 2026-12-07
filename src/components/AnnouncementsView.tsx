import React, { useMemo, useState } from 'react';
import {
  Archive,
  BellRing,
  Megaphone,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Announcement } from '../types/models';
import { formatDateDDMMYYYY, getTodayISO } from '../utils/calculations';

export const AnnouncementsView: React.FC = () => {
  const {
    role,
    currentUserProfile,
    announcements,
    saveAnnouncement,
    deleteAnnouncement,
    getAdminEmailsList,
    notify,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<Announcement['priority']>('normal');
  const [audience, setAudience] = useState<Announcement['audience']>('all');
  const [expiresOn, setExpiresOn] = useState('');
  const [pinned, setPinned] = useState(false);

  const visibleAnnouncements = useMemo(() => {
    const today = getTodayISO();
    const list = isAdmin
      ? announcements
      : announcements.filter(
          (a) =>
            a.active &&
            a.audience === 'all' &&
            (!a.expiresOn || a.expiresOn >= today)
        );
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.publishedDate.localeCompare(a.publishedDate);
    });
  }, [announcements, isAdmin]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      notify('Enter both title and announcement message.', 'error');
      return;
    }
    const item: Announcement = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      message: message.trim(),
      priority,
      audience,
      publishedBy: currentUserProfile?.displayName || 'Admin',
      publishedDate: getTodayISO(),
      expiresOn,
      pinned,
      active: true,
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveAnnouncement(item, true);
    setShowModal(false);
    setTitle('');
    setMessage('');
    setPriority('normal');
    setAudience('all');
    setExpiresOn('');
    setPinned(false);
  };

  const togglePin = async (a: Announcement) => {
    await saveAnnouncement({ ...a, pinned: !a.pinned, clientUpdatedAt: Date.now() }, false);
  };

  const toggleActive = async (a: Announcement) => {
    await saveAnnouncement({ ...a, active: !a.active, clientUpdatedAt: Date.now() }, false);
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-tight">
            Announcements &amp; Notices
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Official updates, holiday notices, and operational circulars for Jain Gases Agency
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_6px_16px_rgba(0,98,230,0.28)] active:scale-95 transition-transform self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Announcement
          </button>
        )}
      </div>

      {visibleAnnouncements.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <Megaphone className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <div className="font-display font-bold text-base text-slate-900 dark:text-white">
            No announcements right now
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isAdmin ? 'Post a notice to keep your team informed.' : 'Important agency updates will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAnnouncements.map((item) => (
            <div
              key={item.id}
              className={`rounded-2xl border p-4 shadow-xs transition-all ${
                !item.active
                  ? 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-65'
                  : item.priority === 'urgent'
                  ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                  : item.priority === 'important'
                  ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                  : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-100 text-blue-700 text-[10px] font-bold">
                        <Pin className="w-3 h-3" /> Pinned
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase ${
                        item.priority === 'urgent'
                          ? 'bg-rose-100 text-rose-700'
                          : item.priority === 'important'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {item.priority}
                    </span>
                    {isAdmin && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500">
                        {item.audience === 'all' ? 'All Staff' : 'Admins Only'}
                      </span>
                    )}
                    {!item.active && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-bold">
                        Archived
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white mt-2 flex items-center gap-1.5">
                    {item.priority === 'urgent' && <BellRing className="w-4 h-4 text-rose-600 shrink-0" />}
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-1.5 whitespace-pre-wrap leading-relaxed">
                    {item.message}
                  </p>
                  <div className="text-[11px] text-slate-400 mt-2.5 flex flex-wrap gap-x-3">
                    <span>Posted by {item.publishedBy}</span>
                    <span>On {formatDateDDMMYYYY(item.publishedDate)}</span>
                    {item.expiresOn && <span>Valid till {formatDateDDMMYYYY(item.expiresOn)}</span>}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void togglePin(item)}
                      className={`p-2 rounded-xl transition-colors ${
                        item.pinned
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title={item.pinned ? 'Unpin' : 'Pin to top'}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleActive(item)}
                      className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title={item.active ? 'Archive' : 'Reactivate'}
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    {role === 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => void deleteAnnouncement(item.id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handlePublish}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#0062E6] to-[#1E8EFF] text-white flex items-center justify-between">
              <div className="font-display font-bold text-base">Publish Announcement</div>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded-xl hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Diwali Holiday Schedule"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Message</label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write the full notice for employees..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Announcement['priority'])}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as Announcement['audience'])}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="all">All Staff</option>
                    <option value="admins">Admins Only</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Auto-Expire On (Optional)</label>
                <input
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="w-4 h-4 accent-[#0062E6] rounded"
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Pin to top &amp; show highlight banner on Home Dashboard
                </span>
              </label>
            </div>
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
              >
                Publish Notice
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
