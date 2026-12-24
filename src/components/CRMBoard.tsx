import React, { useEffect, useState } from 'react';
import { MessageCircle, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';
import { formatCurrency, stripPhone } from '../lib/helpers';

const STAGES = [
  { id: 'New', label: 'New', color: 'bg-blue-500' },
  { id: 'Closing', label: 'Closing', color: 'bg-emerald-500' },
  { id: 'Pelanggan Lama', label: 'Pelanggan Lama', color: 'bg-purple-500' },
];

export function CRMBoard({ className }: { className?: string }) {
  const { contacts, fetchContacts, deleteContact, setActiveTab, setActiveConversationId, conversations, updateContact } = useAppStore();
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string; name: string }>({ isOpen: false, id: '', name: '' });

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  const handleOpenChat = (contactId: string) => {
    const conv = conversations.find(c => c.contact_id === contactId);
    if (conv) {
      // Set tab first, then conversation (avoids layout race on mobile)
      setActiveTab('chat');
      setTimeout(() => setActiveConversationId(conv.id), 50);
    } else {
      setActiveTab('chat');
    }
  };

  const confirmDelete = () => {
    if (deleteModal.id) {
      deleteContact(deleteModal.id);
    }
    setDeleteModal({ isOpen: false, id: '', name: '' });
  };

  return (
    <div className={cn("flex-1 flex flex-col bg-slate-50 h-full overflow-hidden", className)}>
      <div className="p-6 border-b border-slate-200 bg-white flex-shrink-0">
        <h1 className="text-2xl font-bold text-slate-800">CRM Pipeline</h1>
        <p className="text-slate-500 mt-1">Manage your customer relationships</p>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:overflow-x-auto md:overflow-y-auto">
        <div className="flex flex-col gap-4 md:flex-row md:gap-6 md:h-full md:min-w-max">
          {STAGES.map((stage) => {
            // Filter out contacts with no real name and no conversation
            const validContacts = contacts.filter(c => {
              const name = (c.name || '').trim();
              const hasRealName = name.length > 0 && name.toLowerCase() !== 'unknown';
              const hasConversation = conversations.some(conv => conv.contact_id === c.id);
              return hasRealName && hasConversation;
            });
            const stageContacts = validContacts.filter(c => {
              if (stage.id === 'New') {
                return !c.crm_stage || c.crm_stage === 'New' || c.crm_stage === 'Contacted';
              }
              return c.crm_stage === stage.id;
            });
            
            return (
              <div key={stage.id} className="w-full md:flex-1 md:min-w-64 flex flex-col bg-slate-100/50 rounded-2xl border border-slate-200">
                <div className="p-4 flex items-center justify-between border-b border-slate-200/60">
                  <div className="flex items-center gap-2">
                    <div className={cn("w-3 h-3 rounded-full", stage.color)} />
                    <h3 className="font-semibold text-slate-700">{stage.label}</h3>
                  </div>
                  <span className="px-2.5 py-0.5 bg-slate-200 text-slate-600 rounded-full text-xs font-medium">
                    {stageContacts.length}
                  </span>
                </div>
                
                <div className="max-h-96 md:flex-1 md:max-h-none overflow-y-auto p-3 space-y-3 custom-scrollbar">
                  <AnimatePresence>
                    {stageContacts.map((contact) => (
                      <motion.div
                        layout
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        key={contact.id}
                        className="group bg-white p-4 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all relative cursor-pointer"
                        onClick={() => handleOpenChat(contact.id)}
                      >
                        <div className="flex items-start justify-between mb-1">
                          <h4 className="font-bold text-slate-800">{contact.name}</h4>
                          {contact.notes?.trim() && (
                            <span className="text-[9px] bg-amber-50 text-amber-600 border border-amber-200 px-1.5 py-0.5 rounded-full ml-1 flex-shrink-0">Catatan</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mb-1">{stripPhone(contact.phone)}</p>
                        {contact.notes?.trim() && (
                          <p className="text-[11px] text-slate-500 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1 mb-2 truncate">
                            {contact.notes.slice(0, 60)}{contact.notes.length > 60 ? '…' : ''}
                          </p>
                        )}
                        
                        <div className="flex items-center justify-between text-sm mt-3 pt-3 border-t border-slate-100">
                          <select
                            value={contact.crm_stage}
                            onClick={(e) => e.stopPropagation()}
                            onChange={async (e) => {
                              const newStage = e.target.value;
                              // If moving to Closing and already was Closing before → Pelanggan Lama
                              if (newStage === 'Closing' && contact.crm_stage === 'Pelanggan Lama') {
                                updateContact(contact.id, { crm_stage: 'Pelanggan Lama' });
                              } else {
                                updateContact(contact.id, { crm_stage: newStage });
                              }
                            }}
                            className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-600 outline-none focus:border-blue-500"
                          >
                            {STAGES.map(s => (
                              <option key={s.id} value={s.id}>{s.label}</option>
                            ))}
                          </select>
                        </div>

                        <div className="absolute top-3 right-3 flex gap-1 bg-white/90 backdrop-blur-sm rounded-lg p-1 shadow-sm border border-slate-100 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleOpenChat(contact.id)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                            title="Open Chat"
                          >
                            <MessageCircle size={16} />
                          </button>
                          <button
                            onClick={() => setDeleteModal({ isOpen: true, id: contact.id, name: contact.name })}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                            title="Delete Contact"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {deleteModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm">
            <h2 className="text-xl font-bold mb-2">Delete Contact</h2>
            <p className="text-slate-600 mb-6">
              Are you sure you want to delete <strong>{deleteModal.name}</strong>? This will also delete all associated conversations and messages.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteModal({ isOpen: false, id: '', name: '' })} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button onClick={confirmDelete} className="px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
