import React, { useState, useEffect, useRef, useCallback } from 'react';
import EmojiPicker, { EmojiClickData, Theme, EmojiStyle } from 'emoji-picker-react';
import {
  ArrowLeft, MoreVertical, Send, Bot, User,
  MessageSquare, Search, X, Edit2, Check,
  StickyNote, ChevronRight, ChevronUp, ChevronDown, Sparkles, Loader2, Smile,
  Paperclip, Mic, MicOff, Play, FileAudio, Image as ImageIcon, File, Ban,
  ShoppingCart,
} from 'lucide-react';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';
import { formatTime, getInitials, avatarColor, stripPhone } from '../lib/helpers';
import { supabase } from '../lib/supabase';
import { N8N_MANUAL, N8N_MEDIA, WA_INSTANCE, EVO_URL, EVO_KEY, BACKEND_URL } from '../config';

interface MediaQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  caption: string;
  mediaType: 'image' | 'audio' | 'video' | 'document';
}

export function ChatPanel({ className }: { className?: string }) {
  const {
    activeConversationId, setActiveConversationId,
    conversations, messages, fetchMessages, addMessage,
    updateConversation, updateContact, setTyping, fetchOrders,
  } = useAppStore();

  const [input, setInput] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');
  const [showSummary, setShowSummary] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [summary, setSummary] = useState('');
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [blobUrls, setBlobUrls] = React.useState<Record<string, string>>({});
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [contextMenu, setContextMenu] = useState<{msgId: string; x: number; y: number; sender: string; waMessageId?: string; remoteJid?: string; createdAt: string; content?: string} | null>(null);
  const [deletedMsgIds, setDeletedMsgIds] = useState<Set<string>>(new Set());
  const [botDeletedMsgIds, setBotDeletedMsgIds] = useState<Set<string>>(new Set());
  const [pendingMedia, setPendingMedia] = useState<MediaQueueItem[]>([]);
  const [isSendingQueue, setIsSendingQueue] = useState(false);
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch image from Evolution API with auth header
  const getImageUrl = React.useCallback(async (url: string, msgId: string) => {
    if (!url) return;
    if (url.startsWith('data:') || url.startsWith('blob:')) { setBlobUrls(p => ({ ...p, [msgId]: url })); return; }
    // Supabase Storage public URL — langsung pakai tanpa fetch
    if (url.includes('/storage/v1/object/public/')) { setBlobUrls(p => ({ ...p, [msgId]: url })); return; }
    // Already a blob or cached
    if (blobUrls[msgId]) return;
    // Raw base64 without prefix
    if (!url.startsWith('http')) {
      const isJpeg = url.startsWith('/9j/');
      const isPng = url.startsWith('iVBOR');
      const mime = isPng ? 'image/png' : 'image/jpeg';
      setBlobUrls(p => ({ ...p, [msgId]: `data:${mime};base64,${url}` }));
      return;
    }
    // URL from Evolution API - fetch with apikey
    try {
      const res = await fetch(url, { headers: EVO_KEY ? { 'apikey': EVO_KEY } : {} });
      if (res.ok) {
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        setBlobUrls(p => ({ ...p, [msgId]: blobUrl }));
      }
    } catch { setBlobUrls(p => ({ ...p, [msgId]: url })); }
  }, [blobUrls]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const shouldStopRef = useRef(false);
  const isCancelledRef = useRef(false);
  const audioChunksRef = useRef<Blob[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isSendingRef = useRef(false);
  const typingDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Kirim typing presence ke WhatsApp via Evolution API
  const sendTypingPresence = (phone: string, presence: 'composing' | 'paused') => {
    if (!EVO_URL || !EVO_KEY || !WA_INSTANCE) return;
    // Hapus @s.whatsapp.net - Evolution API legacy butuh nomor saja
    const cleanPhone = phone.replace('@s.whatsapp.net', '').replace('@c.us', '');
    fetch(`${EVO_URL}/chat/sendPresence/${WA_INSTANCE}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': EVO_KEY,
      },
      body: JSON.stringify({
        number: cleanPhone,
        presence,
        delay: 1200,
      }),
    }).catch(() => {});
  };

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderProducts, setOrderProducts] = useState<any[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCart, setOrderCart] = useState<{name:string;qty:number;price:number}[]>([]);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [contactOrders, setContactOrders] = useState<any[]>([]);
  const [contactOrdersLoading, setContactOrdersLoading] = useState(false);

  const fetchOrderProducts = async () => {
    setOrderLoading(true);
    try {
      const r = await fetch((import.meta.env.VITE_BACKEND_URL||'https://domain-anda.example')+'/api/products');
      const d = await r.json();
      setOrderProducts(Array.isArray(d)?d:(Array.isArray(d.data)?d.data:[]));
    } catch { setOrderProducts([]); }
    setOrderLoading(false);
  };

  const addToCart = (p: any) => {
    setOrderCart(prev => {
      const ex = prev.find(x => x.name===p['Nama Barang']);
      if(ex) return prev.map(x => x.name===p['Nama Barang']?{...x,qty:x.qty+1}:x);
      return [...prev,{name:p['Nama Barang'],qty:1,price:p['Harga Netto']}];
    });
  };

  const removeFromCart = (name: string) => {
    setOrderCart(prev => prev.map(x => x.name===name?{...x,qty:x.qty-1}:x).filter(x=>x.qty>0));
  };

  const submitOrder = async () => {
    setOrderSubmitting(true);
    try {
      await fetch((import.meta.env.VITE_BACKEND_URL||'https://domain-anda.example')+'/api/orders',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          contact_id:conversation.contact_id,
          conversation_id:conversation.id,
          items:orderCart
        })
      });
      setOrderCart([]);
      setShowOrderModal(false);
      fetchOrders();
      if (conversation?.contact_id) fetchContactOrders(conversation.contact_id);
    } catch {}
    setOrderSubmitting(false);
  };

  const conversation = conversations.find(c => c.id === activeConversationId);
  const contact = conversation?.contacts;
  const fetchContactOrders = async (cid: string) => {
    if (!cid) return;
    setContactOrdersLoading(true);
    try {
      const res = await fetch((import.meta.env.VITE_BACKEND_URL||'https://domain-anda.example')+'/api/orders?contact_id='+cid);
      const d = await res.json();
      const rawOrders = Array.isArray(d.orders) ? d.orders : [];
      const mergedMap: Record<string, any> = {};
      for (const o of rawOrders) {
        const key = o.product_name + '_' + o.status;
        if (mergedMap[key]) {
          mergedMap[key].qty += o.qty;
          mergedMap[key].total += o.total;
        } else {
          mergedMap[key] = { ...o };
        }
      }
      setContactOrders(Object.values(mergedMap));
    } catch { setContactOrders([]); }
    setContactOrdersLoading(false);
  };
  const deleteContactOrder = async (orderId: string) => {
    await fetch((import.meta.env.VITE_BACKEND_URL||'https://domain-anda.example')+'/api/orders/'+orderId, { method: 'DELETE' });
    if (conversation?.contact_id) fetchContactOrders(conversation.contact_id);
    fetchOrders();
  };
  const doneOrders = async () => {
    if (!conversation?.contact_id) return;
    await fetch((import.meta.env.VITE_BACKEND_URL||'https://domain-anda.example')+'/api/orders/done', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({contact_id: conversation.contact_id}),
    });
    setContactOrders([]);
    fetchOrders();
  };
  const notes = contact?.notes ?? '';
  const hasNotes = notes.trim().length > 0;

  // Fetch messages saat buka conversation
  useEffect(() => {
    if (activeConversationId) {
      // Clear previous messages instantly then fetch new ones
      fetchMessages(activeConversationId).then(() => {
        setTimeout(() => scrollToBottom('instant'), 50);
      });
    }
  }, [activeConversationId]);

  // Force re-fetch every time conversation opens (fix messages not showing)
  useEffect(() => {
    if (!activeConversationId) return;
    const timer = setTimeout(() => {
      fetchMessages(activeConversationId);
    }, 500);
    return () => clearTimeout(timer);
  }, [activeConversationId]);

  // Realtime subscription untuk pesan baru (ganti polling)
  useEffect(() => {
    if (!activeConversationId) return;
    const channel = supabase
      .channel(`messages:${activeConversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConversationId}`
        },
        () => {
          fetchMessages(activeConversationId);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeConversationId]);

  // Fetch authenticated images — lazy via IntersectionObserver
  React.useEffect(() => {
    const imageMsgs = messages.filter(m => m.conversation_id === activeConversationId && m.media_type === 'image' && m.media_url);
    if (!imageMsgs.length) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target as HTMLElement;
          const msgId = el.dataset.imgmsgid;
          if (msgId) {
            const msg = imageMsgs.find(m => m.id === msgId);
            if (msg) getImageUrl(msg.media_url!, msg.id);
            observer.unobserve(el);
          }
        }
      });
    }, { rootMargin: '300px' });
    imageMsgs.forEach(m => {
      const el = msgRefs.current[m.id];
      if (el) { el.dataset.imgmsgid = m.id; observer.observe(el); }
    });
    return () => observer.disconnect();
  }, [messages, activeConversationId]);

  // Auto-scroll saat messages berubah
  const prevMsgCount = useRef(0);
  useEffect(() => {
    const msgs = messages.filter(m => m.conversation_id === activeConversationId);
    if (msgs.length > prevMsgCount.current) {
      prevMsgCount.current = msgs.length;
      scrollToBottom('smooth');
    }
  }, [messages, activeConversationId]);


  // Scroll ke search result
  useEffect(() => {
    setSearchIdx(0);
  }, [searchQuery]);

  // Mark as read saat buka conversation
  useEffect(() => {
    if (!activeConversationId) return;
    fetch(BACKEND_URL + '/api/mark-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation_id: activeConversationId }),
    }).catch(() => {});
  }, [activeConversationId]);

  useEffect(() => {
    if (!searchQuery || searchHits.length === 0) return;
    const target = searchHits[searchIdx];
    if (target) {
      msgRefs.current[target.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchIdx, searchQuery]);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  if (!activeConversationId || !conversation || !contact) {
    return (
      <div className={cn('flex-1 flex flex-col items-center justify-center bg-slate-50', className)}>
        <div className="w-16 h-16 bg-blue-100 text-blue-500 rounded-full flex items-center justify-center mb-4">
          <MessageSquare size={32} />
        </div>
        <h2 className="text-xl font-semibold text-slate-700">Vintech CRM</h2>
        <p className="text-slate-400 mt-1 text-sm">Pilih conversation untuk mulai</p>
      </div>
    );
  }

  const handleToggleMode = async () => {
    const newMode = conversation.mode === 'bot' ? 'manual' : 'bot';
    updateConversation(conversation.id, { mode: newMode });
    await supabase.from('conversations').update({ mode: newMode }).eq('id', conversation.id);
    setShowMenu(false);
  };

  const handleSummarize = async () => {
    const convMsgs = messages.filter(m => m.conversation_id === activeConversationId);
    if (convMsgs.length === 0) return;
    setIsSummarizing(true);
    setShowSummary(true);
    setSummary('');
    try {
      // Gunakan sender field yang benar
      const customerMsgs = convMsgs.filter(m => m.sender === 'customer');
      const agentMsgs = convMsgs.filter(m => m.sender === 'bot' || m.sender === 'agent');
      const allText = customerMsgs.map(m => (m as any).content || '').join(' ').toLowerCase();

      // Deteksi topik tanpa emoji
      const topik: string[] = [];
      if (allText.match(/harga|price|berapa|cost/)) topik.push('Tanya harga');
      if (allText.match(/pesan|order|beli|mau beli|minta/)) topik.push('Ingin memesan');
      if (allText.match(/kirim|pengiriman|ongkir|delivery/)) topik.push('Tanya pengiriman');
      if (allText.match(/komplain|rusak|masalah|problem|kecewa/)) topik.push('Ada komplain');
      if (allText.match(/stok|tersedia|ready|ada tidak/)) topik.push('Cek ketersediaan');
      if (allText.match(/bayar|transfer|dp|lunas|payment/)) topik.push('Pembayaran');
      if (allText.match(/jadwal|janji|temu|kunjung/)) topik.push('Jadwal/Janji temu');
      if (topik.length === 0) topik.push('Percakapan umum');

      // Buat narasi ringkasan dari pesan pelanggan via AI
      const msgPayload = convMsgs.slice(-30).map(m => ({
        sender: (m as any).sender || 'unknown',
        body: (m as any).content || (m as any).body || '',
      }));
      let narasi = 'Menganalisis percakapan...';
      try {
        const aiRes = await fetch(BACKEND_URL + '/api/summarize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: msgPayload, contact_name: contact?.name || 'Pelanggan' }),
        });
        const aiData = await aiRes.json();
        if (aiData.ok) narasi = aiData.narasi;
        else narasi = 'Gagal mendapatkan ringkasan AI.';
      } catch { narasi = 'Gagal menghubungi server.'; }

      // Percakapan penting (3 pesan customer pertama)
      const custTexts = customerMsgs.map(m => (m as any).content || '').filter(Boolean);
      const pesanPenting = custTexts.slice(0, 3).map((t, i) => `${i+1}. ${t.slice(0, 70)}${t.length > 70 ? '...' : ''}`);

      const lastMsg = convMsgs[convMsgs.length - 1];
      const lastTime = lastMsg?.created_at
        ? new Date(lastMsg.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '-';

            setSummary(JSON.stringify({
        customer: customerMsgs.length,
        agent: agentMsgs.length,
        total: convMsgs.length,
        topik,
        narasi,
        pesanPenting,
        lastTime,
        lastBody: lastMsg?.body?.slice(0, 80) || '-',
      }));
    } catch {
      setSummary('ERROR');
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSaveNotes = async () => {
    if (isSavingNotes) return;
    setIsSavingNotes(true);
    await updateContact(contact.id, { notes: notesDraft });
    setIsSavingNotes(false);
    setShowNotesPanel(false);
  };

  const handleSend = async () => {
    const content = input.trim();
    if (!content || isSendingRef.current) return;
    isSendingRef.current = true;

    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = '38px';

    try {
      // Step 1: Insert ke Supabase, ambil ID untuk dikirim ke n8n
      const { data: inserted, error } = await supabase
        .from('messages')
        .insert([{
          conversation_id: conversation.id,
          sender: 'agent',
          content,
          wa_status: 'sent',
        }])
        .select('id')
        .single();

      if (!error && inserted) {
        addMessage({
          id: inserted.id,
          conversation_id: conversation.id,
          sender: 'agent',
          content,
          wa_status: 'sent',
          created_at: new Date().toISOString(),
        });
        await supabase.from('conversations').update({
          last_message: content,
          last_message_at: new Date().toISOString(),
        }).eq('id', conversation.id);


        if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
        sendTypingPresence(contact.phone, 'paused');

        // Step 2: Kirim ke n8n → n8n kirim WA → dapat wa_message_id → update Supabase
        // Selalu kirim ke n8n manual webhook (agent bisa override bot mode)
        if (N8N_MANUAL && conversation?.platform !== 'gmail') {
          // Bersihkan nomor - Evolution API butuh nomor tanpa @s.whatsapp.net
          const cleanPhone = contact.phone
            .replace('@s.whatsapp.net', '')
            .replace('@c.us', '')
            .replace(/\D/g, '');
          fetch(N8N_MANUAL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phone: cleanPhone,
              message: content,
              mode: 'manual',
              instance: WA_INSTANCE,
              conversationId: conversation.id,
              db_message_id: inserted.id,
              skip_db: true,
            }),
          }).catch(console.error);
        }
        if (conversation?.platform === 'gmail') {
          const { data: gmailAcc } = await supabase
            .from('gmail_accounts')
            .select('email')
            .limit(1)
            .single();
          const fromEmail = gmailAcc?.email || '';
          fetch(BACKEND_URL + '/api/gmail-send-media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from_email: fromEmail,
              to_email: contact.phone,
              subject: 'Re: Pesan',
              caption: content,
              media_url: '',
              media_type: '',
              thread_id: conversation.external_id || '',
              conversation_id: conversation.id,
              db_message_id: inserted?.id || '',
              file_name: '',
            }),
          }).catch(console.error);
        }
      } else {
        setInput(content);
      }
    } catch (err) {
      console.error('Send error:', err);
      setInput(content);
    } finally {
      isSendingRef.current = false;
    }
  };

  // Upload media ke Supabase Storage lalu kirim
  const handleMediaSend = async (file: File, captionOverride?: string) => {
    if (!file) return;
    setIsUploading(true);
    try {
      // Tentukan media_type
      let media_type: 'image' | 'audio' | 'video' | 'document' = 'document';
      if (file.type.startsWith('image/')) media_type = 'image';
      else if (file.type.startsWith('audio/')) media_type = 'audio';
      else if (file.type.startsWith('video/')) media_type = 'video';

      // Upload ke Supabase Storage → public URL (konsisten dengan penerimaan)
      let media_url = '';
      let evoVideoUrl = ''; // URL MP4 sementara (hanya video)
      // Optimistic: tampilkan SEBELUM upload (blob URL sementara)
      const captionEarly = captionOverride !== undefined ? captionOverride : (media_type === 'document' ? file.name : '');
      const blobPreviewUrl = media_type === 'image' ? URL.createObjectURL(file) : '';
      addMessage({
        id: `opt_${Date.now()}`,
        conversation_id: conversation.id,
        sender: 'agent',
        content: captionEarly,
        wa_status: 'sent',
        media_url: blobPreviewUrl,
        media_type,
        created_at: new Date().toISOString(),
      });
      if (media_type === 'video') {
        // Ekstrak JPEG via backend ffmpeg
        try {
          const formData = new FormData();
          formData.append('file', file);
          const thumbRes = await fetch(BACKEND_URL + '/extract-thumbnail', {
            method: 'POST',
            body: formData,
          });
          const thumbJson = await thumbRes.json();
          if (thumbJson.ok && thumbJson.jpeg_url) {
            media_url = thumbJson.jpeg_url;
          }
        } catch (_e) {
          // thumbnail gagal, lanjut tanpa thumbnail
        }
        // Upload MP4 sementara -> kirim ke WA lalu delete
        const mp4Name = `${crypto.randomUUID()}.mp4`;
        const { data: md } = await supabase.storage.from('media').upload(mp4Name, file, { contentType: file.type, upsert: false });
        if (md) {
          const { data: mu } = supabase.storage.from('media').getPublicUrl(md.path);
          evoVideoUrl = mu.publicUrl;
        }
      } else {
        // Kompres image sebelum upload (sama seperti received)
        let uploadFile = file;
        if (media_type === 'image') {
          try {
            const compressed = await new Promise<Blob | null>((resolve) => {
              const img = new Image();
              img.onload = () => {
                const MAX = 800;
                let w = img.width, h = img.height;
                if (Math.max(w, h) > MAX) {
                  const ratio = MAX / Math.max(w, h);
                  w = Math.round(w * ratio);
                  h = Math.round(h * ratio);
                }
                const cv = document.createElement('canvas');
                cv.width = w; cv.height = h;
                const ctx = cv.getContext('2d');
                if (!ctx) { resolve(null); return; }
                ctx.drawImage(img, 0, 0, w, h);
                cv.toBlob((b) => resolve(b), 'image/jpeg', 0.6);
              };
              img.onerror = () => resolve(null);
              img.src = URL.createObjectURL(file);
            });
            if (compressed) uploadFile = new File([compressed], `${crypto.randomUUID()}.jpg`, { type: 'image/jpeg' });
          } catch (_e) { /* gagal kompres, pakai file asli */ }
        }
        // Compress document before upload
        if (media_type === 'document') {
          try {
            const docForm = new FormData();
            docForm.append('file', uploadFile, uploadFile.name);
            const compRes = await fetch(BACKEND_URL + '/compress-document', {
              method: 'POST',
              body: docForm,
            });
            if (compRes.ok) {
              const compBlob = await compRes.blob();
              if (compBlob.size < uploadFile.size) {
                uploadFile = new File([compBlob], uploadFile.name, { type: uploadFile.type });
              }
            }
          } catch (_e) { /* gagal kompres dokumen, pakai file asli */ }
        }
        // Compress audio before upload (Gmail only)
        if (media_type === 'audio') {
          try {
            const audioForm = new FormData();
            audioForm.append('file', uploadFile, uploadFile.name);
            const compRes = await fetch(BACKEND_URL + '/compress-audio', {
              method: 'POST',
              body: audioForm,
            });
            if (compRes.ok) {
              const compBlob = await compRes.blob();
              if (compBlob.size < uploadFile.size) {
                uploadFile = new File([compBlob], uploadFile.name.replace(/\.[^.]+$/, '.ogg'), { type: 'audio/ogg' });
              }
            }
          } catch (_e) { /* gagal kompres audio, pakai file asli */ }
        }
        const fileExt = uploadFile.name.split('.').pop() || 'bin';
        const fileName = `${crypto.randomUUID()}.${fileExt}`;
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('media')
          .upload(fileName, uploadFile, { contentType: uploadFile.type, upsert: false });
        if (uploadError || !uploadData) {
          alert('Gagal upload file. Coba lagi.');
          setIsUploading(false);
          return;
        }
        const { data: urlData } = supabase.storage
          .from('media')
          .getPublicUrl(uploadData.path);
        media_url = urlData.publicUrl;
      }
      if (!media_url) {
        // Cleanup MP4 sementara kalau JPEG extraction gagal
        if (evoVideoUrl) {
          const p = decodeURIComponent(evoVideoUrl.split('/object/public/media/')[1]?.split('?')[0] || '');
          if (p) supabase.storage.from('media').remove([p]).catch(() => {});
        }
        alert('Gagal upload file. Coba lagi.');
        setIsUploading(false);
        return;
      }

      const caption = captionOverride !== undefined ? captionOverride : (media_type === 'document' ? file.name : '');

      // Simpan ke DB
      const { data: inserted } = await supabase
        .from('messages')
        .insert([{
          conversation_id: conversation.id,
          sender: 'agent',
          content: caption,
          wa_status: 'sent',
          media_url,
          media_type,
        }])
        .select('id')
        .single();

      if (inserted) {
        addMessage({
          id: inserted.id,
          conversation_id: conversation.id,
          sender: 'agent',
          content: caption,
          wa_status: 'sent',
          media_url,
          media_type,
          created_at: new Date().toISOString(),
        });
      }

      await supabase.from('conversations').update({
        last_message: `[${media_type}] ${caption}`,
        last_message_at: new Date().toISOString(),
      }).eq('id', conversation.id);

      if (conversation?.platform === 'gmail') {
        // Kirim via Gmail attachment
        const { data: gmailAcc } = await supabase
          .from('gmail_accounts')
          .select('email')
          .limit(1)
          .single();
        const fromEmail = gmailAcc?.email || '';
        const gmailAttachUrl = evoVideoUrl || media_url;
        await fetch(BACKEND_URL + '/api/gmail-send-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from_email: fromEmail,
            to_email: contact.phone,
            subject: 'Re: Pesan',
            caption,
            media_url: gmailAttachUrl,
            media_type,
            thread_id: conversation.external_id || '',
            conversation_id: conversation.id,
            db_message_id: inserted?.id || '',
            file_name: file.name,
          }),
        }).catch(console.error);
        if (evoVideoUrl) {
          const mp4Path = decodeURIComponent(evoVideoUrl.split('/object/public/media/')[1]?.split('?')[0] || '');
          if (mp4Path) supabase.storage.from('media').remove([mp4Path]).catch(() => {});
        }
      } else {
        // Kirim langsung ke backend /api/send-media → Evolution API sendMedia
        const cleanPhone = contact.phone.replace('@s.whatsapp.net','').replace('@c.us','').replace(/\D/g,'');
        const evoMediaUrl = evoVideoUrl || media_url;
        await fetch(BACKEND_URL + '/api/send-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: cleanPhone,
            media_url: evoMediaUrl,
            media_type,
            caption,
            conversation_id: conversation.id,
            db_message_id: inserted?.id || '',
          file_name: file.name,
              skip_db: true,
          }),
        }).catch(console.error);
        // Delete MP4 sementara setelah kirim ke WA
        if (evoVideoUrl) {
          const mp4Path = decodeURIComponent(evoVideoUrl.split('/object/public/media/')[1]?.split('?')[0] || '');
          if (mp4Path) supabase.storage.from('media').remove([mp4Path]).catch(() => {});
        }
      }
    } catch (e) {
      console.error('Media send error:', e);
    } finally {
      setIsUploading(false);
    }
  };

  // Kirim semua item di queue pendingMedia secara sequential
  const handleSendQueue = async () => {
    if (isSendingQueue || pendingMedia.length === 0) return;
    setIsSendingQueue(true);
    const queue = [...pendingMedia];
    setPendingMedia([]);

    if (conversation?.platform === 'gmail') {
      const { data: gmailAcc } = await supabase
        .from('gmail_accounts')
        .select('email')
        .limit(1)
        .single();
      const fromEmail = gmailAcc?.email || '';
      const mediaUrls: string[] = [];
      const mediaTypes: string[] = [];
      const emailUrls: string[] = [];
      const mp4Paths: string[] = [];
      const caption = queue.map(item => item.caption).filter(Boolean).join(', ');
      for (const item of queue) {
        try {
          if (item.mediaType === 'video') {
            // Extract thumbnail JPEG via backend (sama seperti single send)
            try {
              const formData = new FormData();
              formData.append('file', item.file);
              const thumbRes = await fetch(BACKEND_URL + '/extract-thumbnail', {
                method: 'POST',
                body: formData,
              });
              const thumbJson = await thumbRes.json();
              if (thumbJson.ok && thumbJson.jpeg_url) {
                mediaUrls.push(thumbJson.jpeg_url);
                mediaTypes.push('video');
              }
            } catch (_e) { /* thumbnail gagal, skip */ }
            // Upload MP4 sementara untuk dikirim ke email lalu dihapus
            const mp4Name = `${crypto.randomUUID()}.mp4`;
            const { data: md } = await supabase.storage.from('media').upload(mp4Name, item.file, { contentType: item.file.type, upsert: false });
            if (md) {
              const { data: mu } = supabase.storage.from('media').getPublicUrl(md.path);
              emailUrls.push(mu.publicUrl);
              mp4Paths.push(mp4Name);
            }
          } else {
            let uploadFile = item.file;
            if (item.mediaType === 'image') {
              try {
                const compressed = await new Promise<Blob | null>((resolve) => {
                  const img = new Image();
                  img.onload = () => {
                    const MAX = 800;
                    let w = img.width, h = img.height;
                    if (Math.max(w, h) > MAX) { const ratio = MAX / Math.max(w, h); w = Math.round(w * ratio); h = Math.round(h * ratio); }
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    const ctx = cv.getContext('2d');
                    if (!ctx) { resolve(null); return; }
                    ctx.drawImage(img, 0, 0, w, h);
                    cv.toBlob((b) => resolve(b), 'image/jpeg', 0.6);
                  };
                  img.onerror = () => resolve(null);
                  img.src = URL.createObjectURL(item.file);
                });
                if (compressed) uploadFile = new File([compressed], `${crypto.randomUUID()}.jpg`, { type: 'image/jpeg' });
              } catch (_e) { /* pakai file asli */ }
            }
            // Compress document before upload (multi-queue Gmail)
            if (item.mediaType === 'document') {
              try {
                const docForm = new FormData();
                docForm.append('file', uploadFile, uploadFile.name);
                const compRes = await fetch(BACKEND_URL + '/compress-document', {
                  method: 'POST',
                  body: docForm,
                });
                if (compRes.ok) {
                  const compBlob = await compRes.blob();
                  if (compBlob.size < uploadFile.size) {
                    uploadFile = new File([compBlob], uploadFile.name, { type: uploadFile.type });
                  }
                }
              } catch (_e) { /* gagal kompres dokumen, pakai file asli */ }
            }
            // Compress audio before upload (Gmail only)
            if (item.mediaType === 'audio') {
              try {
                const audioForm = new FormData();
                audioForm.append('file', uploadFile, uploadFile.name);
                const compRes = await fetch(BACKEND_URL + '/compress-audio', {
                  method: 'POST',
                  body: audioForm,
                });
                if (compRes.ok) {
                  const compBlob = await compRes.blob();
                  if (compBlob.size < uploadFile.size) {
                    uploadFile = new File([compBlob], uploadFile.name.replace(/\.[^.]+$/, '.ogg'), { type: 'audio/ogg' });
                  }
                }
              } catch (_e) { /* gagal kompres audio, pakai file asli */ }
            }
            const fileExt = uploadFile.name.split('.').pop() || 'bin';
            const fileName = `${crypto.randomUUID()}.${fileExt}`;
            const { data: uploadData } = await supabase.storage
              .from('media')
              .upload(fileName, uploadFile, { contentType: uploadFile.type, upsert: false });
            if (uploadData) {
              const { data: urlData } = supabase.storage.from('media').getPublicUrl(uploadData.path);
              if (urlData.publicUrl) {
                mediaUrls.push(urlData.publicUrl);
                emailUrls.push(urlData.publicUrl);
                mediaTypes.push(item.mediaType || 'image');
              }
            }
          }
        } catch (_e) { /* skip file gagal upload */ }
      }
      if (mediaUrls.length > 0) {
        // Kirim caption sebagai pesan teks terpisah sebelum media
        if (caption) {
          const { data: insertedCaption } = await supabase
            .from('messages')
            .insert([{
              conversation_id: conversation.id,
              sender: 'agent',
              content: caption,
              wa_status: 'sent',
              media_url: '',
              media_type: null,
            }])
            .select('id')
            .single();
          if (insertedCaption) {
            addMessage({
              id: insertedCaption.id,
              conversation_id: conversation.id,
              sender: 'agent',
              content: caption,
              wa_status: 'sent',
              media_url: '',
              media_type: null,
              created_at: new Date().toISOString(),
            });
          }
        }
        for (let mi = 0; mi < mediaUrls.length; mi++) {
          const mu = mediaUrls[mi];
          const mt = mediaTypes[mi] || 'image';
          const { data: insertedMu } = await supabase
            .from('messages')
            .insert([{
              conversation_id: conversation.id,
              sender: 'agent',
              content: '',
              wa_status: 'sent',
              media_url: mu,
              media_type: mt,
            }])
            .select('id')
            .single();
          if (insertedMu) {
            addMessage({
              id: insertedMu.id,
              conversation_id: conversation.id,
              sender: 'agent',
              content: '',
              wa_status: 'sent',
              media_url: mu,
              media_type: mt,
              created_at: new Date().toISOString(),
            });
          }
        }
        await supabase.from('conversations').update({
          last_message: `[image] ${caption}`,
          last_message_at: new Date().toISOString(),
        }).eq('id', conversation.id);
        await fetch(BACKEND_URL + '/api/gmail-send-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from_email: fromEmail,
            to_email: contact.phone,
            subject: 'Re: Pesan',
            caption: caption,
            media_url: '',
            media_urls: emailUrls,
            media_type: 'image',
            thread_id: conversation.external_id || '',
            conversation_id: conversation.id,
            db_message_id: '',
            file_name: '',
          }),
        }).catch(console.error);
        for (const mp4p of mp4Paths) {
          supabase.storage.from('media').remove([mp4p]).catch(() => {});
        }
      }
      setIsSendingQueue(false);
      return;
    }

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      await handleMediaSend(item.file, item.caption);
      if (i < queue.length - 1) {
        const delay = item.mediaType === 'video' ? 3500 : 1500;
        await new Promise(r => setTimeout(r, delay));
      }
    }
    setIsSendingQueue(false);
  };

  // Voice note recording
  const startRecording = async () => {
    shouldStopRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
      const mrOptions = mimeType ? { mimeType } : {};
      const mr = new MediaRecorder(stream, mrOptions);
      audioChunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data); };
      mr.onstop = async () => {
        const finalMime = mimeType || 'audio/webm';
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        stream.getTracks().forEach(t => t.stop());
        if (!blob.size) { alert('VN kosong - coba rekam lebih lama'); return; }
      if (isCancelledRef.current) { isCancelledRef.current = false; return; }
        try {
          setIsUploading(true);
          const vnForm = new FormData();
          const vnBlob = new Blob([blob], { type: finalMime });
          vnForm.append('file', vnBlob, `voice_${Date.now()}.${ext}`);
          vnForm.append('conversation_id', conversation.id);
          vnForm.append('phone', contact.phone.replace('@s.whatsapp.net','').replace('@c.us','').replace(/\D/g,''));
          const res = await fetch(BACKEND_URL + '/send-voicenote', { method: 'POST', body: vnForm });
          const json = await res.json();
          if (!json.ok) { alert('VN gagal: ' + json.error); }
        } catch(e: unknown) { alert('VN error: ' + (e instanceof Error ? e.message : String(e))); }
        finally { setIsUploading(false); }
      };
      mr.start(100);
      mediaRecorderRef.current = mr;
      if (shouldStopRef.current) {
        mr.stop();
        setIsRecording(false);
        return;
      }
      setIsRecording(true);
    } catch { alert('Tidak bisa akses mikrofon'); }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      try { mediaRecorderRef.current.requestData(); } catch(_e) {}
    mediaRecorderRef.current.stop();
    } else {
      shouldStopRef.current = true;
    }
    setIsRecording(false);
  };

  const cancelRecording = () => {
    isCancelledRef.current = true;
    if (mediaRecorderRef.current) {
      try { mediaRecorderRef.current.stop(); } catch(_e) {}
    } else {
      shouldStopRef.current = true;
    }
    audioChunksRef.current = [];
    setIsRecording(false);
  };

  // Ambil pesan dari conversation aktif, sort by created_at, dedup by id
  const convMessages = Array.from(
    new Map(
      messages
        .filter(m => m.conversation_id === activeConversationId)
        .map(m => [m.id, m])
    ).values()
  ).sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const searchHits = searchQuery
    ? convMessages.filter(m => m.content.toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  const displayMessages = searchQuery ? searchHits : convMessages;


  // Komponen status centang WA
  const StatusIcon = ({ status }: { status?: string | null }) => {
    // Dibaca - centang 2 biru terang
    if (status === 'read') return (
      <svg width="18" height="12" viewBox="0 0 18 12" className="inline flex-shrink-0">
        <path d="M1 6L5 10L11 2" stroke="#60d4f7" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M6 6L10 10L16 2" stroke="#60d4f7" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    );
    // Terkirim ke perangkat - centang 2 abu
    if (status === 'delivered') return (
      <svg width="18" height="12" viewBox="0 0 18 12" className="inline flex-shrink-0">
        <path d="M1 6L5 10L11 2" stroke="rgba(255,255,255,0.55)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M6 6L10 10L16 2" stroke="rgba(255,255,255,0.55)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    );
    // Terkirim - centang 1
    return (
      <svg width="12" height="12" viewBox="0 0 12 12" className="inline flex-shrink-0">
        <path d="M1 6L5 10L11 2" stroke="rgba(255,255,255,0.55)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    );
  };

  const handleContextMenu = (e: React.MouseEvent, msg: any) => {
    e.preventDefault();
    setContextMenu({ msgId: msg.id, x: e.clientX, y: e.clientY, sender: msg.sender, waMessageId: msg.wa_message_id, remoteJid: msg.remote_jid, createdAt: msg.created_at, content: msg.content });
  };
  const handleTouchStart = (e: React.TouchEvent, msg: any) => {
    const touch = e.touches[0];
    touchTimerRef.current = setTimeout(() => {
      setContextMenu({ msgId: msg.id, x: touch.clientX, y: touch.clientY, sender: msg.sender, waMessageId: msg.wa_message_id, remoteJid: msg.remote_jid, createdAt: msg.created_at, content: msg.content });
    }, 600);
  };
  const handleTouchEnd = () => {
    if (touchTimerRef.current) { clearTimeout(touchTimerRef.current); touchTimerRef.current = null; }
  };
  const handleDeleteMsg = async (deleteForEveryone: boolean) => {
    if (!contextMenu) return;
    const { msgId, waMessageId, remoteJid, sender } = contextMenu;
    setContextMenu(null);
    if (deleteForEveryone) { setBotDeletedMsgIds(prev => new Set([...prev, msgId])); } else { setDeletedMsgIds(prev => new Set([...prev, msgId])); }
    const body: any = { id: msgId, delete_for_everyone: deleteForEveryone, wa_message_id: waMessageId, remote_jid: remoteJid, sender: sender, conversation_id: activeConversationId };
    try { await fetch(BACKEND_URL + '/api/delete-message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch {}
  };
  return (
    <div className={cn('flex flex-col relative', className)} style={{ height: '100%', overflow: 'hidden', background: '#ffffff' }}>

      {/* ── HEADER ─────────────────────────── */}
      <div className="px-3 py-2 flex items-center gap-2 flex-shrink-0" style={{ background: '#ffffff', minHeight: '56px', borderBottom: '1px solid #e2e8f0' }}>

        <button onClick={() => setActiveConversationId(null)}
          className="md:hidden p-2 text-slate-500 hover:text-slate-700 rounded-full flex-shrink-0">
          <ArrowLeft size={20} />
        </button>

        <div className={cn('w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center text-white text-sm font-semibold', avatarColor(contact.name))}>
          {getInitials(contact.name)}
        </div>

        <div className="flex-1 min-w-0">
          {isEditingName ? (
            <div className="flex items-center gap-1">
              <input type="text" value={editNameValue}
                onChange={(e) => setEditNameValue(e.target.value)}
                className="font-semibold text-slate-800 text-sm border-b-2 border-blue-400 outline-none bg-transparent flex-1 min-w-0"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { if (editNameValue.trim()) updateContact(contact.id, { name: editNameValue.trim() }); setIsEditingName(false); }
                  if (e.key === 'Escape') setIsEditingName(false);
                }} />
              <button onClick={() => { if (editNameValue.trim()) updateContact(contact.id, { name: editNameValue.trim() }); setIsEditingName(false); }}
                className="p-1 text-blue-600"><Check size={14} /></button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 group flex-wrap">
              <span className="font-semibold text-slate-800 text-sm truncate max-w-[110px]">{contact.name}</span>
              <button onClick={() => { setEditNameValue(contact.name); setIsEditingName(true); }}
                className="text-slate-400 hover:text-slate-600 opacity-0 group-hover:opacity-100 flex-shrink-0">
                <Edit2 size={11} />
              </button>
              {hasNotes && (
                <button
                  onClick={() => { setNotesDraft(notes); setShowNotesPanel(true); }}
                  className="flex items-center gap-0.5 px-1.5 py-0.5 bg-amber-50 text-amber-600 border border-amber-200 rounded-full text-[10px] font-medium flex-shrink-0 hover:bg-amber-100 max-w-[100px]"
                  title={notes}>
                  <StickyNote size={9} />
                  <span className="truncate">{notes.length > 14 ? notes.substring(0, 14) + '…' : notes}</span>
                </button>
              )}
            </div>
          )}
          <p className="text-xs text-slate-400 truncate">{stripPhone(contact.phone)}</p>
        </div>

        {/* Order button */}
        <button onClick={() => { setShowOrderModal(true); fetchOrderProducts(); fetchContactOrders(conversation?.contact_id||''); }}
          className="flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100 transition-colors">
          <ShoppingCart size={13} />
          <span>Order</span>
        </button>
        {/* Ringkasan button */}
        <button onClick={handleSummarize}
          className="flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 transition-colors">
          <Sparkles size={13} />
          <span className="hidden sm:inline">Ringkasan</span>
        </button>

        {/* Mode toggle */}
        <button onClick={handleToggleMode}
          className={cn('flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 transition-colors',
            conversation.mode === 'bot' ? 'bg-slate-100 text-slate-600 border border-slate-200' : 'bg-amber-400 text-white'
          )}>
          {conversation.mode === 'bot' ? <Bot size={13} /> : <User size={13} />}
          <span className="hidden sm:inline">{conversation.mode === 'bot' ? 'Bot' : 'Manual'}</span>
        </button>

        <button onClick={() => { setIsSearching(!isSearching); setSearchQuery(''); }}
          className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full flex-shrink-0">
          {isSearching ? <X size={18} /> : <Search size={18} />}
        </button>

        <div className="relative flex-shrink-0">
          <button onClick={() => setShowMenu(!showMenu)}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full">
            <MoreVertical size={18} />
          </button>
          {showMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
              <div className="absolute right-0 top-10 bg-white rounded-xl shadow-xl border border-slate-200 z-50 w-52 overflow-hidden">
                <button onClick={() => { setNotesDraft(notes); setShowNotesPanel(true); setShowMenu(false); }}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <StickyNote size={14} className="text-amber-500" />
                    <span>Catatan</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {hasNotes && <span className="w-2 h-2 bg-amber-400 rounded-full" />}
                    <ChevronRight size={14} className="text-slate-400" />
                  </div>
                </button>
                <div className="px-3 pt-2 pb-1">
                  <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">CRM Stage</p>
                </div>
                {[
                  { id: 'New', color: 'bg-blue-500' },
                  { id: 'Closing', color: 'bg-emerald-500' },
                  { id: 'Pelanggan Lama', color: 'bg-purple-500' },
                ].map(({ id: stage, color }) => (
                  <button key={stage}
                    onClick={() => { updateContact(contact.id, { crm_stage: stage }); setShowMenu(false); }}
                    className={cn('w-full text-left px-4 py-2.5 text-sm hover:bg-slate-50 flex items-center justify-between',
                      contact.crm_stage === stage ? 'text-blue-600 font-semibold bg-blue-50' : 'text-slate-700'
                    )}>
                    <div className="flex items-center gap-2">
                      <span className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', color)} />
                      {stage}
                    </div>
                    {contact.crm_stage === stage && <Check size={14} />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Search bar */}
      {isSearching && (
        <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-2 flex-shrink-0">
          <Search size={15} className="text-slate-400 flex-shrink-0" />
          <input type="text" placeholder="Cari pesan..." value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 text-sm outline-none bg-transparent" autoFocus />
          {searchQuery && searchHits.length > 0 && (
            <>
              <span className="text-xs text-slate-400 flex-shrink-0">{searchIdx + 1}/{searchHits.length}</span>
              <button onClick={() => setSearchIdx(i => Math.max(0, i - 1))}
                disabled={searchIdx === 0}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30">
                <ChevronUp size={16} />
              </button>
              <button onClick={() => setSearchIdx(i => Math.min(searchHits.length - 1, i + 1))}
                disabled={searchIdx >= searchHits.length - 1}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30">
                <ChevronDown size={16} />
              </button>
            </>
          )}
          {searchQuery && searchHits.length === 0 && (
            <span className="text-xs text-slate-400">Tidak ditemukan</span>
          )}
        </div>
      )}

      {/* ── SUMMARY PANEL ───────────────────── */}
      {showSummary && (() => {
        let d: any = null;
        try { d = JSON.parse(summary); } catch {}
        return (
          <div className="border-b border-slate-200 bg-white" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            <div className="flex items-center justify-between px-4 py-2.5 bg-blue-600 sticky top-0 z-10">
              <div className="flex items-center gap-1.5 text-white font-semibold text-sm">
                <Sparkles size={14} /> Ringkasan Percakapan
              </div>
              <button onClick={() => setShowSummary(false)} className="text-white/80 hover:text-white"><X size={16} /></button>
            </div>
            {isSummarizing ? (
              <div className="flex items-center gap-2 text-slate-500 text-xs px-4 py-4">
                <Loader2 size={13} className="animate-spin text-blue-500" /> Menganalisis percakapan...
              </div>
            ) : !d ? (
              <div className="px-4 py-3 text-xs text-slate-400">Gagal membuat ringkasan.</div>
            ) : (
              <div className="px-4 py-3 space-y-3">
                {/* Narasi */}
                <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                  <p className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide mb-1">Ringkasan</p>
                  <p className="text-xs text-slate-700 leading-relaxed">{d.narasi}</p>
                </div>
                {/* Stats */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Total Pesan', val: d.total, color: 'text-slate-700' },
                    { label: 'Dari Pelanggan', val: d.customer, color: 'text-blue-600' },
                    { label: 'Dari Agent', val: d.agent, color: 'text-emerald-600' },
                  ].map(s => (
                    <div key={s.label} className="bg-slate-50 rounded-xl p-2.5 text-center border border-slate-100">
                      <div className={`text-xl font-bold ${s.color}`}>{s.val}</div>
                      <div className="text-[9px] text-slate-400 mt-0.5 leading-tight">{s.label}</div>
                    </div>
                  ))}
                </div>


              </div>
            )}
          </div>
        );
      })()}

      {/* ── MESSAGES ───────────────────────── */}
      <div ref={scrollContainerRef} onScroll={() => { const el = scrollContainerRef.current; if (el) setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 120); }} className="flex-1 overflow-y-auto px-3 py-3 custom-scrollbar" style={{ 
  overscrollBehavior: 'contain',
  background: '#eef2f7',
  backgroundImage: `
    linear-gradient(135deg, rgba(219,234,254,0.5) 25%, transparent 25%),
    linear-gradient(225deg, rgba(219,234,254,0.5) 25%, transparent 25%),
    linear-gradient(315deg, rgba(219,234,254,0.5) 25%, transparent 25%),
    linear-gradient(45deg,  rgba(219,234,254,0.5) 25%, transparent 25%)
  `,
  backgroundSize: '24px 24px',
  backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0'
}}>
        <div className="flex flex-col gap-2 min-h-full">
          {convMessages.length === 0 && (
            <div className="flex items-center justify-center py-12 text-slate-400 text-sm">
              Belum ada pesan
            </div>
          )}

          {displayMessages.filter(m => !deletedMsgIds.has(m.id)).map((rawMsg) => { const msg = (botDeletedMsgIds.has(rawMsg.id) || rawMsg.bot_deleted) ? {...rawMsg, wa_status: 'bot_deleted'} : rawMsg;
            const isCustomer = msg.sender === 'customer';
            const isBot = msg.sender === 'bot';
            const isCurrentHit = searchQuery && searchHits[searchIdx]?.id === msg.id;
      const isDeleted = msg.wa_status === 'deleted' || msg.wa_status === 'bot_deleted' || msg.content === 'Pesan ini telah dihapus';

            return (
              <div key={msg.id}
                ref={el => { msgRefs.current[msg.id] = el; }}
                className={cn('flex select-none',
                  msg.media_url && (msg.media_type === 'image' || msg.media_type === 'video') ? 'max-w-[80%]' : 'max-w-[78%]',
                  isCustomer ? 'self-start' : 'self-end ml-auto justify-end'
                )}
                onContextMenu={(e) => handleContextMenu(e, msg)}
                onTouchStart={(e) => handleTouchStart(e, msg)}
                onTouchEnd={handleTouchEnd}>
                <div className={cn(
                  'shadow-sm text-sm break-words relative overflow-hidden',
                  msg.media_url && (msg.media_type === 'image' || msg.media_type === 'video') ? 'p-0' : 'px-3 py-1.5',
                  isCustomer
                    ? 'bg-white text-slate-800 rounded-2xl border border-slate-100'
                    : isBot
                    ? 'text-white rounded-2xl'
                    : 'text-white rounded-2xl',
                  isCurrentHit && 'ring-2 ring-yellow-400 ring-offset-1'
                )}
                style={!isCustomer
                    ? { background: msg.media_url && msg.media_type === 'image' ? 'transparent' : '#3b82f6' }
                    : msg.media_url && msg.media_type === 'image' ? { background: 'transparent' } : {}}>
                  {/* Bot label */}
                  {isBot && (
                    <div className="flex items-center gap-1 mb-1">
                      <span className="text-[9px] text-white/70 font-semibold uppercase tracking-wide">Bot · Mia</span>
                    </div>
                  )}
                  {/* Media display */}
                  {msg.media_url && msg.media_type === 'image' && (() => {
                    // Detect if content is a filename (skip showing it)
                    const isFilename = !msg.content 
                      || /\.(jpg|jpeg|png|gif|webp|mp4|mov|pdf|doc|docx|webm|ogg|mp3|m4a|wav|png)$/i.test(msg.content)
                      || /^Screenshot_/i.test(msg.content)
                      || /^IMG_/i.test(msg.content)
                      || /^VID_/i.test(msg.content)
                      || /^image\./i.test(msg.content);
                    const hasCaption = msg.content && !isFilename;
                    return (
                      <div className="overflow-hidden rounded-2xl" style={
                        isCustomer
                          ? { border: '1px solid #e2e8f0' }
                          : { background: hasCaption ? '#3b82f6' : 'transparent' }
                      }>
                        <div className="relative">
                          <img
                            src={
                              (msg.media_url?.startsWith('data:') || msg.media_url?.startsWith('blob:')) ? msg.media_url :
                              blobUrls[msg.id] ||
                              msg.media_url || ''
                            }
                            alt="image"
                            loading="lazy"
                            className="w-full cursor-pointer block"
                            style={{ maxHeight: '360px', minWidth: '240px', width: '100%', objectFit: 'cover', display: 'block' }}
                            onClick={() => setLightboxUrl(msg.media_url?.startsWith('data:') ? msg.media_url : blobUrls[msg.id] || msg.media_url!)}
                            onError={(e) => { (e.target as HTMLImageElement).style.display='none'; }}
                          />
                          {!hasCaption && (
                            <div className="absolute bottom-1.5 right-2 flex items-center gap-1 bg-black/40 rounded-full px-1.5 py-0.5">
                              <span className="text-[10px] text-white">{formatTime(msg.created_at)}</span>
                              {!isCustomer && !isBot && <StatusIcon status={msg.wa_status ?? 'sent'} />}
                            </div>
                          )}
                        </div>
                        {hasCaption && (
                          <div className={cn('px-3 py-1.5 text-sm', isCustomer ? 'bg-white text-slate-800' : 'text-white')}
                            style={!isCustomer ? { background: '#3b82f6' } : {}}>
                            {(() => {
                              if (isCustomer && conversation?.platform === 'gmail' && msg.content?.startsWith('**')) {
                                const match = msg.content.match(/^\*\*(.+?)\*\*\n\n([\s\S]*)$/);
                                if (match) {
                                  return (<div><p className="text-xs font-semibold text-slate-500 mb-1">Judul: {match[1]}</p><p className="whitespace-pre-wrap leading-relaxed">Isi pesan: {match[2]}</p></div>);
                                }
                              }
                              return <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>;
                            })()}
                            <div className={cn('flex items-center gap-1 mt-0.5', isCustomer ? 'justify-start' : 'justify-end')}>
                              <span className={cn('text-[10px]', isCustomer ? 'text-slate-400' : 'text-white/60')}>
                                {formatTime(msg.created_at)}
                              </span>
                              {!isCustomer && !isBot && <StatusIcon status={msg.wa_status ?? 'sent'} />}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
            {msg.media_url && msg.media_type === 'audio' && (
              <div className="flex items-center gap-2 rounded-2xl px-3 py-2 mb-1" style={{minWidth: '200px', maxWidth: '240px', border: '1px solid rgba(0,0,0,0.1)'}}>
                <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center" style={{background: '#25D366'}}>
                  <Mic size={14} color="white" />
                </div>
                <audio controls preload="none" src={msg.media_url} className="flex-1" style={{height: '28px', minWidth: '0'}} />
              </div>
            )}
              {isCustomer && conversation?.platform === 'gmail' && msg.media_type === 'audio' && msg.content?.startsWith('**') && (
                <div className="mt-1 px-1">
                  <p className="text-xs font-semibold text-slate-500 mb-0.5">Judul: {((msg.content || '').match(/\*\*(.+?)\*\*/) || [])[1] || ''}</p>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed">Isi pesan: {(msg.content || '').match(/^\*\*(.+?)\*\*(?:\s*\n\n([\s\S]*))?$/)?.[2] || ''}</p>
                </div>
              )}
                  {msg.media_url && msg.media_type === 'video' && (() => {
                    const isFilenameV = !msg.content
                      || /\.(jpg|jpeg|png|gif|webp|mp4|mov|pdf|doc|docx|webm|ogg|mp3|m4a|wav|png)$/i.test(msg.content)
                      || /^Screenshot_/i.test(msg.content)
                      || /^IMG_/i.test(msg.content)
                      || /^VID_/i.test(msg.content)
                      || /^image\./i.test(msg.content);
                    const hasCaptionV = msg.content && !isFilenameV;
                    return (
                      <div className="overflow-hidden rounded-2xl" style={
                        isCustomer
                          ? { border: '1px solid #e2e8f0' }
                          : { background: hasCaptionV ? '#3b82f6' : 'transparent' }
                      }>
                        <div className="relative cursor-pointer" onClick={() => setLightboxUrl(msg.media_url?.startsWith('data:') ? msg.media_url : blobUrls[msg.id] || msg.media_url)}>
                          <img src={msg.media_url} loading="lazy" className="w-full block" style={{ maxHeight: '360px', minWidth: '240px', width: '100%', objectFit: 'cover', display: 'block' }} />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="bg-black bg-opacity-50 rounded-full p-3">
                              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="5,3 19,12 5,21"/></svg>
                            </div>
                          </div>
                          {!hasCaptionV && (
                            <div className="absolute bottom-1.5 right-2 flex items-center gap-1 bg-black/40 rounded-full px-1.5 py-0.5">
                              <span className="text-[10px] text-white">{formatTime(msg.created_at)}</span>
                              {!isCustomer && !isBot && <StatusIcon status={msg.wa_status ?? 'sent'} />}
                            </div>
                          )}
                        </div>
                        {hasCaptionV && (
                          <div className={cn('px-3 py-1.5 text-sm', isCustomer ? 'bg-white text-slate-800' : 'text-white')}
                            style={!isCustomer ? { background: '#3b82f6' } : {}}>
                            {isCustomer && conversation?.platform === 'gmail' && msg.media_type === 'video' && msg.content?.startsWith('**') ? (<><p className="text-xs font-semibold text-slate-500 mb-0.5">Judul: {((msg.content || '').match(/^\*\*(.+?)\*\*(?:\s*\n\n([\s\S]*))?$/) || [])[1] || ''}</p><p className="whitespace-pre-wrap leading-relaxed">Isi pesan: {(msg.content || '').match(/^\*\*(.+?)\*\*(?:\s*\n\n([\s\S]*))?$/)?.[2] || ''}</p></>) : <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>}
                            <div className={cn('flex items-center gap-1 mt-0.5', isCustomer ? 'justify-start' : 'justify-end')}>
                              <span className={cn('text-[10px]', isCustomer ? 'text-slate-400' : 'text-white/60')}>
                                {formatTime(msg.created_at)}
                              </span>
                              {!isCustomer && !isBot && <StatusIcon status={msg.wa_status ?? 'sent'} />}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
            {msg.media_url && msg.media_type === 'document' && (
              <a href={msg.media_url} target="_blank" rel="noreferrer" className="block mb-1">
                <div className="flex items-center gap-2 rounded-lg px-3 py-2" style={{minWidth: '180px', maxWidth: '240px', border: '1px solid rgba(0,0,0,0.1)'}}>
                  <div className="flex-shrink-0 w-9 h-9 rounded-lg flex items-center justify-center" style={{background: '#E84B3A'}}>
                    <File size={18} color="white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold truncate leading-tight" style={{maxWidth: '160px'}}>{msg.content}</p>
                    <p className="text-xs opacity-50 mt-0.5">PDF · Buka dokumen</p>
                  </div>
                </div>
              </a>
            )}
              {isCustomer && conversation?.platform === 'gmail' && msg.media_type === 'document' && msg.content?.startsWith('**') && (
                <div className="mt-1 px-1">
                  <p className="text-xs font-semibold text-slate-500 mb-0.5">Judul: {((msg.content || '').match(/\*\*(.+?)\*\*/) || [])[1] || ''}</p>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed">Isi pesan: {(msg.content || '').match(/^\*\*(.+?)\*\*(?:\s*\n\n([\s\S]*))?$/)?.[2] || ''}</p>
                </div>
              )}
                {/* Text content */}
                {!msg.media_url && (
              msg.wa_status === 'bot_deleted' ? (
                <p className="flex items-center gap-1.5 italic text-sm" style={{color:'#9ca3af'}}><Ban size={14} /> Pesan bot dihapus</p>
              ) : msg.wa_status === 'deleted' || msg.content === 'Pesan ini telah dihapus' ? (
                <p className="flex items-center gap-1.5 italic text-sm" style={{color:'#9ca3af'}}><Ban size={14} /> Pesan ini dihapus</p>
                  ) : isCustomer && conversation?.platform === 'gmail' && msg.content?.startsWith('**') ? (() => {
                      const gmailMatch = (msg.content || '').match(/^\*\*(.*?)\*\*\n\n([\s\S]*)$/);
                      const gmailSubject = gmailMatch?.[1] || '';
                      const gmailBody = gmailMatch?.[2] || msg.content || '';
                      return (
                        <div>
                          <p className="text-xs font-semibold text-slate-500 mb-1">Judul = {gmailSubject || '(no subject)'}</p>
                          <p className="whitespace-pre-wrap leading-relaxed">Isi pesan = {gmailBody}</p>
                        </div>
                      );
                    })() : conversation?.platform === 'gmail' ? (
                <div>
                  <p className="whitespace-pre-wrap leading-relaxed">Isi pesan = {msg.content || ''}</p>
                </div>
              ) : (
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {(msg.content || '...').split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
                      /^https?:\/\//.test(part)
                        ? <a key={i} href={part} target="_blank" rel="noreferrer" className="underline break-all" style={{color: isCustomer ? '#3b82f6' : '#bfdbfe'}}>{part}</a>
                        : part
                    )}
                  </p>
                  )
                )}
                  {!(msg.media_url && (msg.media_type === 'image' || msg.media_type === 'video')) && (
                    <div className={cn('flex items-center gap-1 mt-0.5', isCustomer ? 'justify-start' : 'justify-end')}>
                      <span className={cn('text-[10px]', isCustomer ? 'text-slate-400' : 'text-white/60')}>
                        {formatTime(msg.created_at)}
                      </span>
                      {!isCustomer && !isBot && <StatusIcon status={msg.wa_status ?? 'sent'} />}
                    </div>
                  )}
                  {/* No extra box for images - timestamp already in overlay */}
                </div>
              </div>
            );
          })}

          {/* Typing indicator */}
          {conversation.is_typing && (
            <div className="flex items-end gap-2 self-start">
              <div className="px-4 py-3 bg-white rounded-tr-2xl rounded-b-2xl shadow-sm">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          {showScrollBtn && (
            <button
              onClick={() => scrollToBottom('smooth')}
              className="absolute bottom-20 right-4 z-20 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-lg p-2 transition-all"
              title="Scroll ke bawah"
            >
              <ChevronDown size={20} />
            </button>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* ── LIGHTBOX ──────────────────────── */}
      {lightboxUrl && (
        <div className="fixed inset-0 bg-black/90 z-[100] flex items-center justify-center"
          onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="preview" className="max-w-full max-h-full object-contain rounded-xl" />
          <button className="absolute top-4 right-4 text-white p-2 bg-black/50 rounded-full">
            <X size={20} />
          </button>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,audio/*,video/*,.pdf,.doc,.docx"
        className="hidden"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) {
            const items: MediaQueueItem[] = files.map(f => {
              let mediaType: 'image' | 'audio' | 'video' | 'document' = 'document';
              if (f.type.startsWith('image/')) mediaType = 'image';
              else if (f.type.startsWith('audio/')) mediaType = 'audio';
              else if (f.type.startsWith('video/')) mediaType = 'video';
              return {
                id: crypto.randomUUID(),
                file: f,
                previewUrl: (mediaType === 'image') ? URL.createObjectURL(f) : '',
                caption: mediaType === 'document' ? f.name : '',
                mediaType,
              };
            });
            setPendingMedia(prev => [...prev, ...items]);
          }
          e.target.value = '';
        }}
      />

      {/* ── EMOJI PICKER ───────────────────── */}
      {showEmoji && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowEmoji(false)} />
          <div className="absolute bottom-16 left-2 z-50 shadow-2xl rounded-2xl overflow-hidden">
            <EmojiPicker
              theme={Theme.LIGHT}
              onEmojiClick={(emojiData: EmojiClickData) => {
                setInput(prev => prev + emojiData.emoji);
                textareaRef.current?.focus();
              }}
              width={300}
              height={380}
              searchDisabled
              skinTonesDisabled
              previewConfig={{ showPreview: false }}
              emojiStyle={EmojiStyle.NATIVE}
            />
          </div>
        </>
      )}

      {/* ── MEDIA QUEUE PREVIEW ──────────────── */}
      {pendingMedia.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-200 flex-shrink-0" style={{ background: '#f8fafc' }}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">{pendingMedia.length} file dipilih</span>
            <button onClick={() => setPendingMedia([])} className="text-xs text-red-400 hover:text-red-600">Batal semua</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {pendingMedia.map(item => (
              <div key={item.id} className="flex-shrink-0 w-24">
                <div className="w-24 h-20 rounded-lg overflow-hidden bg-slate-200 flex items-center justify-center relative">
                  {item.mediaType === 'image' && item.previewUrl && (
                    <img src={item.previewUrl} className="w-full h-full object-cover" alt="" />
                  )}
                  {item.mediaType === 'video' && <Play size={24} className="text-slate-400" />}
                  {item.mediaType === 'audio' && <FileAudio size={24} className="text-slate-400" />}
                  {item.mediaType === 'document' && <File size={24} className="text-slate-400" />}
                  <button
                    onClick={() => setPendingMedia(prev => prev.filter(x => x.id !== item.id))}
                    className="absolute top-0.5 right-0.5 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center">
                    <X size={10} className="text-white" />
                  </button>
                </div>
                {item.mediaType !== 'audio' && (
                  <input
                    type="text"
                    value={item.caption}
                    onChange={e => setPendingMedia(prev => prev.map(x => x.id === item.id ? { ...x, caption: e.target.value } : x))}
                    placeholder={item.mediaType === 'document' ? item.file.name : 'Caption...'}
                    className="mt-1 w-full text-xs px-1.5 py-1 rounded border border-slate-200 bg-white outline-none"
                  />
                )}
              </div>
            ))}
          </div>
          <button
            onClick={handleSendQueue}
            disabled={isSendingQueue}
            className="mt-2 w-full py-1.5 rounded-lg text-sm font-medium text-white flex items-center justify-center gap-1.5 disabled:opacity-60"
            style={{ background: '#2563eb' }}>
            {isSendingQueue ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {isSendingQueue ? 'Mengirim...' : `Kirim ${pendingMedia.length} file`}
          </button>
        </div>
      )}

      {/* ── INPUT ──────────────────────────── */}
      <div className="px-2 py-2 flex items-end gap-1.5 flex-shrink-0" style={{ background: '#f1f5f9', borderTop: '1px solid #e2e8f0' }}>
        {/* Emoji button */}
        <button
          onClick={() => setShowEmoji(v => !v)}
          className={cn(
            'w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all',
            showEmoji ? 'bg-blue-100 text-blue-500' : 'bg-white text-slate-400 hover:text-blue-500 hover:bg-blue-50 shadow-sm'
          )}>
          <Smile size={18} />
        </button>
        {/* Attach button */}
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-9 h-9 rounded-full bg-white flex items-center justify-center flex-shrink-0 text-slate-400 hover:text-blue-500 hover:bg-blue-50 shadow-sm transition-all disabled:opacity-50">
          {isUploading ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={18} />}
        </button>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            e.target.style.height = '38px';
            e.target.style.height = Math.min(e.target.scrollHeight, 96) + 'px';
            if (contact?.phone) {
              sendTypingPresence(contact.phone, 'composing');
              if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
              typingDebounceRef.current = setTimeout(() => {
                sendTypingPresence(contact.phone, 'paused');
              }, 3000);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Ketik pesan..."
          rows={1}
          className="flex-1 px-4 py-2 bg-white rounded-2xl text-sm outline-none resize-none leading-relaxed shadow-sm"
          style={{ minHeight: '40px', maxHeight: '96px', overflow: 'hidden' }}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim()}
          className={cn(
            'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all shadow-sm',
            input.trim()
              ? 'text-white'
              : 'bg-slate-200 text-slate-400'
          )}
          style={input.trim() ? { background: '#2563eb' } : {}}>
          <Send size={16} />
        </button>
        {/* Voice note button */}
        {isRecording && (
          <button
            onClick={cancelRecording}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-200 hover:bg-slate-300 text-slate-500 flex-shrink-0"
            title="Batalkan"
          >
            <span style={{fontSize:'18px', lineHeight:1}}>✕</span>
          </button>
        )}
        <button
          onClick={isRecording ? stopRecording : startRecording}
          className={cn(
            'w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all shadow-sm',
            isRecording ? 'bg-red-500 text-white animate-pulse' : 'bg-white text-slate-400 hover:text-red-400 hover:bg-red-50'
          )}>
          {isRecording ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
      </div>

      {/* ── NOTES PANEL ────────────────────── */}
      {showNotesPanel && (
        <>
          <div className="fixed inset-0 bg-black/40 z-40" onClick={() => setShowNotesPanel(false)} />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl z-50 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <StickyNote size={18} className="text-amber-500" />
                <h3 className="font-semibold text-slate-800">Catatan — {contact.name}</h3>
              </div>
              <button onClick={() => setShowNotesPanel(false)}
                className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-full">
                <X size={18} />
              </button>
            </div>
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Tulis catatan tentang kontak ini..."
              className="w-full h-32 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none resize-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 custom-scrollbar"
              autoFocus
            />
            <div className="flex justify-end gap-2 mt-3">
              <button onClick={() => setShowNotesPanel(false)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
                Batal
              </button>
              <button
                onClick={handleSaveNotes}
                disabled={isSavingNotes}
                className="px-4 py-2 text-sm bg-amber-500 text-white rounded-lg hover:bg-amber-600 font-medium disabled:opacity-60 flex items-center gap-2">
                {isSavingNotes && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {isSavingNotes ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </>
      )}
      {contextMenu && (
        <div className="fixed inset-0 z-50" onClick={() => setContextMenu(null)}>
          <div
            className="absolute bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden min-w-[180px]"
            style={{ top: Math.min(contextMenu.y, window.innerHeight - 120), left: Math.min(contextMenu.x, window.innerWidth - 200) }}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="block w-full text-left px-4 py-3 text-sm text-slate-700 hover:bg-slate-50" onClick={() => { if (contextMenu?.content) { navigator.clipboard.writeText(contextMenu.content); } setContextMenu(null); }}>Salin pesan</button>
              <button className="block w-full text-left px-4 py-3 text-sm text-slate-700 hover:bg-slate-50" onClick={() => handleDeleteMsg(false)}>Hapus untuk saya</button>
            {contextMenu.sender !== 'customer' && Date.now() - new Date(contextMenu.createdAt).getTime() < 300000 && (
              <button className="block w-full text-left px-4 py-3 text-sm text-red-600 hover:bg-red-50 border-t border-slate-100" onClick={() => handleDeleteMsg(true)}>Hapus untuk semua</button>
            )}
          </div>
        </div>
      )}
      {/* Order Modal */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md flex flex-col max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between px-4 py-3">
              <h3 className="font-semibold text-slate-800">Order Produk</h3>
              <button onClick={()=>setShowOrderModal(false)} className="text-slate-400 hover:text-slate-600"><X size={18}/></button>
            </div>
            <div className="px-4 py-2">
              <input value={orderSearch} onChange={e=>setOrderSearch(e.target.value)}
                placeholder="Cari produk..." className="w-full border rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-emerald-300"/>
            </div>
            <div className="px-4 py-2 space-y-1">
              {orderLoading && <p className="text-center text-sm text-slate-400 py-4">Memuat...</p>}
              {orderProducts.filter(p=>p['Nama Barang']?.toLowerCase().includes(orderSearch.toLowerCase())).map((p,i)=>(
                <div key={i} className="flex items-center justify-between py-1.5">
                  <div>
                    <p className="text-sm font-medium text-slate-700">{p['Nama Barang']}</p>
                    <p className="text-xs text-slate-400">Rp {p['Harga Netto']?.toLocaleString('id-ID')}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={()=>removeFromCart(p["Nama Barang"])} className="w-6 h-6 rounded border text-slate-500 hover:bg-slate-100 font-bold">-</button>
                    <span className="w-5 text-center text-sm font-medium">{orderCart.find(x=>x.name===p["Nama Barang"])?.qty||0}</span>
                    <button onClick={()=>addToCart(p)} className="w-6 h-6 rounded bg-emerald-500 text-white hover:bg-emerald-600 font-bold text-white">+</button>
                  </div>
                </div>
              ))}
            </div>
            {orderCart.length>0 && (
              <div className="px-4 py-2 bg-slate-50">
                <p className="text-xs font-semibold text-slate-500 mb-1">Keranjang:</p>
                {orderCart.map((x,i)=>(
                  <div key={i} className="flex items-center justify-between text-sm py-0.5">
                    <span className="text-slate-700">{x.name} x{x.qty}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 text-xs">Rp {(x.price*x.qty).toLocaleString('id-ID')}</span>
                      <button onClick={()=>removeFromCart(x.name)} className="text-red-400 hover:text-red-600"><X size={12}/></button>
                    </div>
                  </div>
                ))}
                <p className="text-xs font-bold text-slate-700 mt-1 pt-1">
                  Total: Rp {orderCart.reduce((a,x)=>a+x.price*x.qty,0).toLocaleString('id-ID')}
                </p>
              </div>
            )}
            <div className="px-4 py-3 flex justify-end gap-2">
              <button onClick={()=>setShowOrderModal(false)} className="text-sm px-3 py-1.5 rounded-lg border text-slate-600 hover:bg-slate-50">Batal</button>
              <button onClick={submitOrder} disabled={orderCart.length===0||orderSubmitting}
                className="text-sm px-4 py-1.5 rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-50">
                {orderSubmitting?'Menyimpan...':'Simpan Order'}
              </button>
            </div>
            {/* Riwayat Order */}
            <div className="px-4 py-3">
              <p className="text-xs font-semibold text-slate-500 mb-2">Riwayat Order</p>
              {contactOrdersLoading && <p className="text-xs text-slate-400">Memuat...</p>}
              {!contactOrdersLoading && contactOrders.length === 0 && (
                <p className="text-xs text-slate-400">Belum ada order</p>
              )}
              {contactOrders.map((o, i) => (
                <div key={i} className="flex items-center justify-between py-1">
                  <span className="text-xs text-slate-700">{o.product_name} x{o.qty}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Rp {o.total?.toLocaleString('id-ID')}</span>
                    <button onClick={() => deleteContactOrder(o.id)} className="text-red-400 hover:text-red-600"><X size={12}/></button>
                  </div>
                </div>
              ))}
              {contactOrders.length > 0 && (
                <button
                  onClick={doneOrders}
                  className="mt-2 w-full text-xs bg-green-500 hover:bg-green-600 text-white py-1.5 rounded"
                >
                  ✓ Selesai / Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
