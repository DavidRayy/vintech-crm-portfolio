import { create } from 'zustand';
import { BACKEND_URL } from './config';
import { supabase } from './lib/supabase';
import { Contact, Conversation, Message, Order } from './types';

interface AppState {
  activeTab: 'chat' | 'crm' | 'dashboard';
  setActiveTab: (tab: 'chat' | 'crm' | 'dashboard') => void;

  conversations: Conversation[];
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  fetchConversations: () => Promise<void>;
  updateConversation: (id: string, updates: Partial<Conversation>) => void;
  setTyping: (conversationId: string, typing: boolean) => void;

  messages: Message[];
  fetchMessages: (conversationId: string) => Promise<void>;
  setMessageStatus: (messageId: string, status: string) => void;

  contacts: Contact[];
  fetchContacts: () => Promise<void>;
  addContact: (contact: Partial<Contact>) => Promise<Contact | null>;
  updateContact: (id: string, updates: Partial<Contact>) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  addMessage: (msg: any) => void;
  markAsRead: (id: string) => void;
  readConversationIds: Set<string>;

  orders: Order[];
  fetchOrders: () => Promise<void>;
  migrateCRMStages: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: 'chat',
  setActiveTab: (tab) => {
    // Clear active conversation when leaving chat tab
    if (tab !== 'chat') {
      set({ activeTab: tab, activeConversationId: null });
    } else {
      set({ activeTab: tab });
    }
  },

  // ─── CONVERSATIONS ──────────────────────────────────────
  conversations: [],
  activeConversationId: null,
  readConversationIds: new Set<string>(),

  setActiveConversationId: (id) => {
    set((state) => {
      const newSet = new Set(state.readConversationIds);
      if (id) newSet.add(id);
      return {
        activeConversationId: id,
        readConversationIds: newSet,
        conversations: state.conversations.map(conv =>
          conv.id === id ? { ...conv, unread_count: 0 } : conv
        ),
      };
    });
    if (id) {
      fetch(BACKEND_URL + '/api/mark-read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversation_id: id }) }).catch(() => {});
    }
  },

  fetchConversations: async () => {
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('id,contact_id,platform,status,mode,last_message,last_message_at,unread_count,created_at,contacts(id,name,phone,platform,crm_stage,total_spent,total_orders,notes,created_at)')
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false });
      if (!error && data) {
        set((state) => {
          const localContactMap = new Map<string, Contact>();
          state.conversations.forEach(c => {
            if (c.contacts) localContactMap.set(c.contacts.id, c.contacts);
          });
          const activeId = state.activeConversationId;
          const readIds = state.readConversationIds;
          const merged = (data as Conversation[]).map(remote => {
            const remoteContact = remote.contacts as Contact | undefined;
            const isActive = activeId === remote.id;
            const isRead = readIds.has(remote.id);
            // Force unread=0 for active OR recently read conversations
            const shouldBeZero = isActive || isRead;
            const unread_count = shouldBeZero ? 0 : remote.unread_count;
            if (shouldBeZero && remote.unread_count > 0) {
              supabase.from('conversations').update({ unread_count: 0 }).eq('id', remote.id);
            }
            if (!remoteContact) return { ...remote, unread_count };
            const localContact = localContactMap.get(remoteContact.id);
            if (!localContact) return { ...remote, unread_count };
            const notesChanged = localContact.notes !== remoteContact.notes;
            const nameChanged = localContact.name !== remoteContact.name;
            if (notesChanged || nameChanged) {
              return { ...remote, unread_count, contacts: { ...remoteContact, notes: localContact.notes, name: localContact.name } };
            }
            return { ...remote, unread_count };
          });
          return { conversations: merged };
        });

        // Auto-assign CRM stage background (non-blocking)
        const contactIdsToUpdate = [...new Set(
          (data as Conversation[])
            .map(conv => conv.contacts as Contact | undefined)
            .filter((c): c is Contact => !!(c && (!c.crm_stage || c.crm_stage === 'Contacted')))
            .map(c => c.id)
        )];
        if (contactIdsToUpdate.length > 0) {
          await supabase.from('contacts').update({ crm_stage: 'New' }).in('id', contactIdsToUpdate);
        }
      }
    } catch (err) {
      console.error('fetchConversations error:', err);
    }
  },

  updateConversation: (id, updates) => {
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, ...updates } : c
      ),
    }));
  },

  setTyping: (conversationId, typing) => {
    set((state) => ({
      conversations: state.conversations.map(c =>
        c.id === conversationId ? { ...c, is_typing: typing } : c
      ),
    }));
  },

  // ─── MESSAGES ───────────────────────────────────────────
  messages: [],

  fetchMessages: async (conversationId) => {
    // Also reset unread when fetching messages
    const activeId = useAppStore.getState().activeConversationId;
    if (activeId === conversationId) {
      supabase.from('conversations').update({ unread_count: 0 }).eq('id', conversationId);
    }
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('id,conversation_id,sender,content,created_at,wa_status,wa_message_id,media_url,media_type')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false }).limit(100);

      if (!error && data) {
        const seen = new Set<string>();
        const unique = (data as Message[]).filter(m => {
          if (seen.has(m.id)) return false;
          seen.add(m.id);
          return true;
        });
        set((state) => {
          const otherMsgs = state.messages.filter(
            m => m.conversation_id !== conversationId
          );
          // Selalu pakai data dari DB - termasuk wa_status terbaru
          const dbIds = new Set(unique.map(m => m.id));
      const optimisticMsgs = state.messages.filter(
        m => m.conversation_id === conversationId && String(m.id).startsWith('opt_') && !dbIds.has(m.id)
      );
      return { messages: [...otherMsgs, ...[...unique.map(m => (m as any).bot_deleted ? {...m, wa_status: 'bot_deleted' as Message['wa_status']} : m)].reverse(), ...optimisticMsgs] };
        });
      }
    } catch (err) {
      console.error('fetchMessages error:', err);
    }
  },

  setMessageStatus: (messageId, status) => {
    set((state) => ({
      messages: state.messages.map(m =>
        m.id === messageId ? { ...m, wa_status: status as Message['wa_status'] } : m
      ),
    }));
  },

  // ─── CONTACTS ───────────────────────────────────────────
  contacts: [],

  fetchContacts: async () => {
    try {
      const { data, error } = await supabase
        .from('contacts')
        .select('id,name,phone,platform,crm_stage,total_spent,total_orders,notes,created_at')
        .order('created_at', { ascending: false });
      if (!error && data) set({ contacts: data as Contact[] });
    } catch (err) {
      console.error('fetchContacts error:', err);
    }
  },

  addContact: async (contact) => {
    try {
      // Auto-assign CRM stage: New by default
      const contactWithCRM = { ...contact, crm_stage: contact.crm_stage || 'New' };
      const { data, error } = await supabase
        .from('contacts').insert([contactWithCRM]).select().single();
      if (!error && data) {
        set((state) => ({ contacts: [data as Contact, ...state.contacts] }));
        return data as Contact;
      }
    } catch (err) {
      console.error('addContact error:', err);
    }
    return null;
  },

  updateContact: async (id, updates) => {
    // 1. Update lokal DULU (optimistic)
    set((state) => ({
      contacts: state.contacts.map(c => c.id === id ? { ...c, ...updates } : c),
      conversations: state.conversations.map(conv => {
        if (conv.contact_id === id && conv.contacts) {
          return { ...conv, contacts: { ...conv.contacts, ...updates } };
        }
        return conv;
      }),
    }));

    // 2. Simpan ke Supabase (TANPA name_locked agar tidak error jika kolom belum ada)
    try {
      const { error } = await supabase
        .from('contacts')
        .update(updates)
        .eq('id', id);

      if (error) {
        console.error('updateContact Supabase error:', error);
        // TIDAK rollback - tetap tampilkan data lokal
        // User bisa coba lagi jika perlu
      }
    } catch (err) {
      console.error('updateContact error:', err);
    }
  },

  deleteContact: async (id) => {
    set((state) => ({
      contacts: state.contacts.filter(c => c.id !== id),
      conversations: state.conversations.filter(c => c.contact_id !== id),
      activeConversationId:
        state.conversations.find(c => c.id === state.activeConversationId)
          ?.contact_id === id ? null : state.activeConversationId,
    }));
    await supabase.from('contacts').delete().eq('id', id);
  },

  deleteConversation: async (id) => {
    set((state) => ({
      conversations: state.conversations.filter(c => c.id !== id),
      messages: state.messages.filter(m => m.conversation_id !== id),
      activeConversationId: state.activeConversationId === id ? null : state.activeConversationId,
    }));
    await supabase.from('messages').delete().eq('conversation_id', id);
    await supabase.from('conversations').delete().eq('id', id);
  },

  markAsRead: (id) => {
    set((state) => {
      const newSet = new Set(state.readConversationIds);
      newSet.add(id);
      return {
        readConversationIds: newSet,
        conversations: state.conversations.map(c =>
          c.id === id ? { ...c, unread_count: 0 } : c
        )
      };
    });
    supabase.from('conversations').update({ unread_count: 0 }).eq('id', id);
  },

  addMessage: (msg) => {
    set((state) => {
      const exists = state.messages.some(m => m.id === msg.id);
      const isActive = state.activeConversationId === msg.conversation_id;
      // Always update conversations.last_message even if duplicate
      const conversations = state.conversations.map(c =>
        c.id === msg.conversation_id
          ? { ...c, last_message: msg.content, last_message_at: msg.created_at, unread_count: isActive ? 0 : (c.unread_count || 0) + 1 }
          : c
      );
      if (exists) return { ...state, conversations };
      // Hapus optimistic messages saat real message masuk
      const filtered = msg.id.startsWith('opt_')
        ? state.messages
        : state.messages.filter(m => !(String(m.id).startsWith('opt_') && m.conversation_id === msg.conversation_id));
      return { messages: [...filtered, msg as any], conversations };
    });
    const activeId = useAppStore.getState().activeConversationId;
    if (msg.conversation_id === activeId) {
      supabase.from('conversations').update({ unread_count: 0 }).eq('id', msg.conversation_id);
    }
  },

  // ─── ORDERS ─────────────────────────────────────────────
  orders: [],

  fetchOrders: async () => {
    try {
      const { data, error } = await supabase
        .from('orders').select('id,order_number,contact_id,status,total,notes,created_at,contacts(name)')
        .order('created_at', { ascending: false });
      if (!error && data) {
        set({ orders: data as Order[] });
        // Auto-assign Closing untuk kontak yang punya order
        const contactIds = [...new Set((data as Order[]).map(o => o.contact_id).filter(Boolean))];
        if (contactIds.length > 0) {
          const { data: stageData } = await supabase
            .from('contacts').select('id,crm_stage').in('id', contactIds);
          const newContactIds = (stageData || [])
            .filter(c => c.crm_stage === 'New').map(c => c.id);
          if (newContactIds.length > 0) {
            await supabase.from('contacts').update({ crm_stage: 'Closing' }).in('id', newContactIds);
          }
        }
      }
    } catch (err) {
      console.error('fetchOrders error:', err);
    }
  },

  migrateCRMStages: async () => {
    try {
      // Fetch semua data sekaligus
      const [{ data: allContacts }, { data: allOrders }, { data: allConvs }] = await Promise.all([
        supabase.from('contacts').select('id, crm_stage, created_at'),
        supabase.from('orders').select('contact_id, created_at'),
        supabase.from('conversations').select('contact_id, last_message_at'),
      ]);
      if (!allContacts || allContacts.length === 0) return;

      // Build lookup maps
      const buyerMap = new Map<string, string>(); // contact_id → last order date
      (allOrders || []).forEach((o: any) => {
        if (o.contact_id && (!buyerMap.has(o.contact_id) || o.created_at > buyerMap.get(o.contact_id)!)) {
          buyerMap.set(o.contact_id, o.created_at);
        }
      });
      const convMap = new Map<string, string>(); // contact_id → last conv date
      (allConvs || []).forEach((c: any) => {
        if (c.contact_id && (!convMap.has(c.contact_id) || c.last_message_at > convMap.get(c.contact_id)!)) {
          convMap.set(c.contact_id, c.last_message_at);
        }
      });

      // Tentukan stage untuk setiap kontak
      const updates: Promise<any>[] = [];
      const newContactsState: any[] = [];

      for (const contact of allContacts) {
        const hasBought = buyerMap.has(contact.id);
        const hasChat = convMap.has(contact.id);
        const cur = contact.crm_stage;

        let newStage: string;

        if (hasBought) {
          const lastOrderDate = buyerMap.get(contact.id)!;
          const lastChatDate = convMap.get(contact.id);
          // Jika ada chat SETELAH order terakhir → Pelanggan Lama
          if (lastChatDate && lastChatDate > lastOrderDate) {
            newStage = 'Pelanggan Lama';
          } else {
            newStage = 'Closing';
          }
        } else if (hasChat) {
          newStage = 'New';
        } else {
          newStage = 'New';
        }

        // Update ke Supabase jika berbeda
        if (newStage !== cur) {
          updates.push(
            supabase.from('contacts')
              .update({ crm_stage: newStage })
              .eq('id', contact.id)
              .then(({ error }) => {
                if (error) console.error('CRM update error:', contact.id, error);
              })
          );
        }
        newContactsState.push({ ...contact, crm_stage: newStage });
      }

      // Jalankan semua update parallel
      if (updates.length > 0) {
        await Promise.all(updates);
      }

      // Update state lokal langsung tanpa fetch ulang
      set((state: any) => ({
        contacts: state.contacts.map((c: any) => {
          const updated = newContactsState.find((n: any) => n.id === c.id);
          return updated ? { ...c, crm_stage: updated.crm_stage } : c;
        })
      }));

      // Juga fetch ulang untuk sinkron
      const { data: refreshed } = await supabase.from('contacts').select('id,name,phone,platform,crm_stage,total_spent,total_orders,notes,created_at');
      if (refreshed) set({ contacts: refreshed as Contact[] });

    } catch (err) {
      console.error('migrateCRMStages error:', err);
    }
  },
}));
