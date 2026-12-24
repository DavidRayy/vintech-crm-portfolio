import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAppStore } from '../store';

export function useRealtime() {
  const fetchingRef = useRef(false);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const safeFetch = async () => {
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      try {
        const { fetchConversations, fetchMessages, activeConversationId } =
          useAppStore.getState();
        await fetchConversations();
      } finally {
        fetchingRef.current = false;
      }
    };


    const channel = supabase
      .channel('crm-vintech-v23')
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'conversations' },
        () => safeFetch()
      )
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const msg = payload.new as { conversation_id: string; sender: string; id: string; content: string; created_at: string; wa_status: string; media_url: string; media_type: string };
          const { setTyping, fetchMessages, fetchConversations, activeConversationId, setMessageInState } =
            useAppStore.getState();

          // Add message directly to state - no re-fetch needed
          if (typeof (useAppStore.getState() as any).addMessage === 'function') {
            (useAppStore.getState() as any).addMessage(msg);
          }

          if (msg.sender === 'customer') {
            const conv = useAppStore.getState().conversations
              .find(c => c.id === msg.conversation_id);
            if (conv?.mode === 'bot') {
              setTyping(msg.conversation_id, true);
              if (typingTimers.current[msg.conversation_id])
                clearTimeout(typingTimers.current[msg.conversation_id]);
              typingTimers.current[msg.conversation_id] = setTimeout(() => {
                setTyping(msg.conversation_id, false);
              }, 15000);
            }
            // Auto-assign Pelanggan Lama jika sudah pernah Closing
            if (conv?.contacts) {
              const contact = conv.contacts as any;
              if (contact.crm_stage === 'Closing') {
                const { updateContact } = useAppStore.getState();
                updateContact(contact.id, { crm_stage: 'Pelanggan Lama' });
              } else if (!contact.crm_stage || contact.crm_stage === 'Contacted') {
                const { updateContact } = useAppStore.getState();
                updateContact(contact.id, { crm_stage: 'New' });
              }
            }
          }

          if (msg.sender === 'bot' || msg.sender === 'agent') {
            if (typingTimers.current[msg.conversation_id])
              clearTimeout(typingTimers.current[msg.conversation_id]);
            setTyping(msg.conversation_id, false);
          }

          // If message is for active conversation, add directly to state (no flicker)
          if (msg.conversation_id === activeConversationId) {
            // Also reset unread immediately
            supabase.from('conversations').update({ unread_count: 0 }).eq('id', activeConversationId);
          }
        }
      )
      .on('postgres_changes',
        // UPDATE messages → wa_status berubah → langsung refresh
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        async (payload) => {
          const { setMessageStatus } =
            useAppStore.getState();
          
          // Update langsung di state tanpa fetch ulang
          if (payload.new?.id && payload.new?.wa_status) {
            setMessageStatus(payload.new.id, payload.new.wa_status);
          }
        }
      )
      .on('postgres_changes',
        // INSERT order baru → auto CRM Closing
        { event: 'INSERT', schema: 'public', table: 'orders' },
        async (payload) => {
          const order = payload.new as { contact_id?: string };
          if (order?.contact_id) {
            const { updateContact } = useAppStore.getState();
            updateContact(order.contact_id, { crm_stage: 'Closing' });
          }
        }
      )
      .subscribe();

    return () => {
      Object.values(typingTimers.current).forEach(clearTimeout);
      supabase.removeChannel(channel);
    };
  }, []);
}
