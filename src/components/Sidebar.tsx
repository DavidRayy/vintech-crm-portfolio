import { useState } from 'react';
import { Search, Plus, Bot, User, StickyNote, X, Trash2 } from 'lucide-react';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';
import { formatTime, getInitials, avatarColor } from '../lib/helpers';

interface SidebarProps { className?: string; }

export function Sidebar({ className }: SidebarProps) {
  const {
    conversations, activeConversationId, setActiveConversationId,
    addContact, fetchConversations, deleteConversation,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'bot' | 'manual' | 'whatsapp' | 'gmail'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [deleteModal, setDeleteModal] = useState<{ open: boolean; id: string; name: string }>({ open: false, id: '', name: '' });
  const [longPressId, setLongPressId] = useState<string | null>(null);
  const [lpTimer, setLpTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  const filtered = conversations
    .filter(c => {
      // Filter out unknown/empty contacts
      const name = (c.contacts?.name || '').trim();
      return name.length > 0 && name.toLowerCase() !== 'unknown';
    })
    .filter(c => filter === 'all' || c.mode === filter || (filter === 'whatsapp' && c.platform === 'whatsapp') || (filter === 'gmail' && c.platform === 'gmail'))
    .filter(c => {
      const name = c.contacts?.name || '';
      const phone = c.contacts?.phone || '';
      const q = search.toLowerCase();
      return name.toLowerCase().includes(q) || phone.includes(q);
    })
    .sort((a, b) => new Date(b.last_message_at || b.created_at).getTime() - new Date(a.last_message_at || a.created_at).getTime());

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  const handleNewChat = async () => {
    if (!newName.trim() || !newPhone.trim()) return;
    const phone = newPhone.trim().replace(/\D/g, '');
    const formatted = phone.endsWith('@s.whatsapp.net') ? phone : `${phone}@s.whatsapp.net`;
    await addContact({ name: newName.trim(), phone: formatted });
    await fetchConversations();
    setIsModalOpen(false);
    setNewName('');
    setNewPhone('');
  };

  const confirmDelete = async () => {
    if (deleteModal.id) await deleteConversation(deleteModal.id);
    setDeleteModal({ open: false, id: '', name: '' });
    setLongPressId(null);
  };

  const startLongPress = (id: string) => {
    const t = setTimeout(() => setLongPressId(id), 500);
    setLpTimer(t);
  };

  const cancelLongPress = () => {
    if (lpTimer) clearTimeout(lpTimer);
    setLpTimer(null);
  };

  return (
    <div className={cn('flex flex-col bg-white border-r border-slate-100', className)}>

      {/* Header */}
      <div className="px-4 pt-4 pb-3 flex-shrink-0">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-blue-600">VINTECH</h1>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 bg-blue-500 text-white text-xs font-bold rounded-full">
                {totalUnread}
              </span>
            )}
          </div>
          <button onClick={() => setIsModalOpen(true)}
            className="w-9 h-9 flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-full transition-colors">
            <Plus size={20} />
          </button>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 rounded-xl px-3 py-2">
          <Search size={15} className="text-slate-400 flex-shrink-0" />
          <input type="text" placeholder="Search chats..." value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm outline-none text-slate-700 placeholder-slate-400" />
          {search && <button onClick={() => setSearch('')}><X size={14} className="text-slate-400" /></button>}
        </div>

        <div className="flex gap-2 mt-3 flex-wrap">
          {(['all', 'bot', 'manual', 'whatsapp', 'gmail'] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium transition-colors flex items-center gap-1',
                filter === f ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              )}>
              {f === 'whatsapp' && <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current flex-shrink-0"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>}
              {f === 'gmail' && <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current flex-shrink-0"><path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 010 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.910 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"/></svg>}
              {f === 'all' ? 'All' : f === 'bot' ? 'Bot' : f === 'manual' ? 'Manual' : f === 'whatsapp' ? 'WhatsApp' : 'Gmail'}
            </button>
          ))}
        </div>
      </div>

      <div className="h-px bg-slate-100 flex-shrink-0" />

      {/* List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <p className="text-sm">Tidak ada chat</p>
          </div>
        )}

        {filtered.map((conv) => {
          const isActive = conv.id === activeConversationId;
          const rawName = (conv.contacts?.name || '').trim();
          const phone = (conv.contacts?.phone || '').replace('@s.whatsapp.net','').replace('@c.us','');
          // Only replace if name is literally a phone number or contains @
          const isPhoneName = rawName.includes('@s.whatsapp') || rawName.includes('@c.us') || /^[0-9]{10,}$/.test(rawName);
          const name = (!rawName || rawName.toLowerCase() === 'unknown' || isPhoneName)
            ? (phone ? phone : 'Unknown')
            : rawName;
          const hasUnread = (conv.unread_count ?? 0) > 0;
          const isTyping = conv.is_typing;
          const showActions = longPressId === conv.id;

          return (
            <div key={conv.id} className="relative">
              <button
                onClick={() => {
                  if (longPressId) { setLongPressId(null); return; }
                  setActiveConversationId(conv.id);
                }}
                onContextMenu={(e) => { e.preventDefault(); setLongPressId(conv.id); }}
                onTouchStart={() => startLongPress(conv.id)}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
                className={cn(
                  'w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b border-slate-50',
                  isActive ? 'bg-blue-50 border-l-[3px] border-l-blue-500'
                    : hasUnread ? 'bg-slate-50 hover:bg-slate-100' : 'hover:bg-slate-50'
                )}
              >
                <div className="relative flex-shrink-0">
                  <div className={cn('w-12 h-12 rounded-full flex items-center justify-center text-white font-semibold text-sm', avatarColor(name))}>
                    {getInitials(name)}
                  </div>
                  {isTyping && <span className="absolute bottom-0 right-0 w-3 h-3 bg-blue-500 border-2 border-white rounded-full" />}
                  {conv.platform === 'gmail' ? (
                    <span className="absolute bottom-0 left-0 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-sm border border-slate-100">
                      <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="#EA4335"><path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 010 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L12 9.548l8.073-6.055C21.69 2.28 24 3.434 24 5.457z"/></svg>
                    </span>
                  ) : (
                    <span className="absolute bottom-0 left-0 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-sm border border-slate-100">
                      <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-2">
                      <span className={cn('text-sm truncate', hasUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-700')}>
                        {name}
                      </span>
                      {(() => {
                        const stage = conv.contacts?.crm_stage;
                        if (!stage) return null;
                        const stageMap: Record<string, { label: string; cls: string }> = {
                          'New': { label: 'New', cls: 'bg-blue-100 text-blue-600 border-blue-200' },
                          'Closing': { label: 'Closing', cls: 'bg-emerald-100 text-emerald-600 border-emerald-200' },
                          'Pelanggan Lama': { label: 'Lama', cls: 'bg-purple-100 text-purple-600 border-purple-200' },
                          'Contacted': { label: 'New', cls: 'bg-blue-100 text-blue-600 border-blue-200' },
                        };
                        const s = stageMap[stage];
                        if (!s) return null;
                        return (
                          <span className={cn('text-[9px] px-1.5 py-0.5 rounded-full border font-semibold flex-shrink-0', s.cls)}>
                            {s.label}
                          </span>
                        );
                      })()}
                      {conv.contacts?.notes?.trim() && (
                        <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full truncate max-w-[90px] flex-shrink-0">
                          {conv.contacts.notes.trim().slice(0, 18)}{conv.contacts.notes.trim().length > 18 ? '…' : ''}
                        </span>
                      )}
                    </div>
                    <span className={cn('text-[11px] flex-shrink-0', hasUnread ? 'text-blue-600 font-semibold' : 'text-slate-400')}>
                      {formatTime(conv.last_message_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {conv.mode === 'bot' ? <Bot size={12} className="text-blue-400 flex-shrink-0" /> : <User size={12} className="text-blue-500 flex-shrink-0" />}
                      {isTyping ? (
                        <span className="text-xs text-blue-500 font-medium">Mengetik...</span>
                      ) : (
                        <p className={cn('text-xs truncate', hasUnread ? 'text-slate-700 font-medium' : 'text-slate-400')}>
                          {conv.last_message || 'Belum ada pesan'}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {conv.contacts?.notes?.trim() && <StickyNote size={11} className="text-amber-500" />}
                      {hasUnread && (
                        <span className="min-w-[20px] h-5 px-1.5 bg-blue-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center">
                          {conv.unread_count > 99 ? '99+' : conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>

              {showActions && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setLongPressId(null)} />
                  <div className="absolute right-3 top-2 z-40 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden">
                    <button
                      onClick={() => setDeleteModal({ open: true, id: conv.id, name })}
                      className="flex items-center gap-2 px-4 py-3 text-sm text-rose-600 hover:bg-rose-50 w-full">
                      <Trash2 size={15} />
                      Hapus Chat
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* New Chat Modal */}
      {isModalOpen && (
        <>
          <div className="fixed inset-0 bg-black/50 z-50" onClick={() => setIsModalOpen(false)} />
          <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 bg-white rounded-2xl p-6 z-50 shadow-2xl max-w-sm mx-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-slate-800">Chat Baru</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-full">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Nama</label>
                <input type="text" value={newName} onChange={e => setNewName(e.target.value)}
                  placeholder="Nama kontak"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  onKeyDown={e => e.key === 'Enter' && handleNewChat()} />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Nomor WA</label>
                <input type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)}
                  placeholder="6281234567890"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  onKeyDown={e => e.key === 'Enter' && handleNewChat()} />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setIsModalOpen(false)}
                className="flex-1 py-2.5 text-sm text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 font-medium">Batal</button>
              <button onClick={handleNewChat} disabled={!newName.trim() || !newPhone.trim()}
                className="flex-1 py-2.5 text-sm text-white bg-blue-600 rounded-xl hover:bg-blue-700 font-medium disabled:opacity-40">Tambah</button>
            </div>
          </div>
        </>
      )}

      {/* Delete Modal */}
      {deleteModal.open && (
        <>
          <div className="fixed inset-0 bg-black/50 z-50" />
          <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 bg-white rounded-2xl p-6 z-50 shadow-2xl max-w-sm mx-auto">
            <h2 className="text-lg font-bold text-slate-800 mb-2">Hapus Chat</h2>
            <p className="text-slate-500 text-sm mb-6">
              Yakin hapus chat dengan <strong>{deleteModal.name}</strong>? Semua pesan akan terhapus permanen.
            </p>
            <div className="flex gap-3">
              <button onClick={() => { setDeleteModal({ open: false, id: '', name: '' }); setLongPressId(null); }}
                className="flex-1 py-2.5 text-sm text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 font-medium">Batal</button>
              <button onClick={confirmDelete}
                className="flex-1 py-2.5 text-sm text-white bg-rose-500 rounded-xl hover:bg-rose-600 font-medium">Hapus</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
