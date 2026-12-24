import { useState, useEffect, useCallback } from 'react';
import { DollarSign, Package, MessageSquare, UserPlus, ArrowUpRight, ArrowDownRight, Minus, Bot, User, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, PieChart, Pie, Cell, Legend } from 'recharts';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';
import { formatCurrency } from '../lib/helpers';
import { supabase } from '../lib/supabase';
import { format, subDays, subMonths, startOfDay } from 'date-fns';
import { id } from 'date-fns/locale';

const PIE_COLORS: Record<string, string> = {
  Paid: '#10b981', Pending: '#f59e0b', Shipped: '#3b82f6', Cancelled: '#ef4444'
};

type Range = '1d' | 'kemarin' | '7d' | '1m' | '3m' | '6m' | '1y' | '2y' | '5y' | '10y';

const RANGE_LABELS: Record<Range, string> = {
  '1d': '1 Hari', 'kemarin': 'Kemarin', '7d': '7 Hari', '1m': '1 Bln', '3m': '3 Bln',
  '6m': '6 Bln', '1y': '1 Thn', '2y': '2 Thn', '5y': '5 Thn', '10y': '10 Thn'
};

function getRangeMs(r: Range): number {
  const d: Record<Range, number> = {
    '1d': 1, 'kemarin': 1, '7d': 7, '1m': 30, '3m': 90,
    '6m': 180, '1y': 365, '2y': 730, '5y': 1825, '10y': 3650
  };
  return d[r] * 86400000;
}

function pct(cur: number, prev: number) {
  if (cur === 0 && prev === 0) return 0;
  if (prev === 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

function StatBadge({ cur, prev }: { cur: number; prev: number }) {
  const p = pct(cur, prev);
  if (p === 0) return (
    <div className="flex items-center gap-0.5 text-slate-500 text-xs font-medium bg-slate-100 px-2 py-0.5 rounded-full">
      <Minus size={12} /><span>0%</span>
    </div>
  );
  return p > 0 ? (
    <div className="flex items-center gap-0.5 text-emerald-600 text-xs font-medium bg-emerald-50 px-2 py-0.5 rounded-full">
      <ArrowUpRight size={12} /><span>+{p}%</span>
    </div>
  ) : (
    <div className="flex items-center gap-0.5 text-red-500 text-xs font-medium bg-red-50 px-2 py-0.5 rounded-full">
      <ArrowDownRight size={12} /><span>{p}%</span>
    </div>
  );
}

interface ChartPoint { name: string; current: number; prev: number; }
interface BarPoint { name: string; pesan: number; }
interface PeriodData {
  revenue: number; orders: number; chats: number; contacts: number;
  messages: number; botChats: number; manualChats: number;
  chart: ChartPoint[];
}

function getDateRange(r: Range) {
  const now = new Date();
  if (r === 'kemarin') {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart.getTime() - 86400000);
    const dayBeforeStart = new Date(yesterdayStart.getTime() - 86400000);
    return { startCur: yesterdayStart, startPrev: dayBeforeStart };
  }
  if (r === '1d') {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const yesterdayStart = new Date(todayStart.getTime() - 86400000);
    return { startCur: todayStart, startPrev: yesterdayStart };
  }
  const ms = getRangeMs(r);
  return {
    startCur: new Date(now.getTime() - ms),
    startPrev: new Date(now.getTime() - ms * 2),
  };
}

function buildSegments(range: Range, startCur: Date, endCur: Date, startPrev: Date) {
  const ms = getRangeMs(range);
  if (range === '1d') {
    return Array.from({ length: 6 }, (_, i) => ({
      label: format(new Date(startCur.getTime() + i * (ms / 6)), 'HH:mm'),
      startCur: new Date(startCur.getTime() + i * (ms / 6)),
      endCur: new Date(startCur.getTime() + (i + 1) * (ms / 6)),
      startPrev: new Date(startPrev.getTime() + i * (ms / 6)),
      endPrev: new Date(startPrev.getTime() + (i + 1) * (ms / 6)),
    }));
  }
  if (range === '7d') {
    return Array.from({ length: 7 }, (_, i) => ({
      label: format(new Date(startCur.getTime() + i * 86400000), 'EEE', { locale: id }),
      startCur: new Date(startCur.getTime() + i * 86400000),
      endCur: new Date(startCur.getTime() + (i + 1) * 86400000),
      startPrev: new Date(startPrev.getTime() + i * 86400000),
      endPrev: new Date(startPrev.getTime() + (i + 1) * 86400000),
    }));
  }
  const weeks = range === '1m' ? 4 : range === '3m' ? 12 : range === '6m' ? 24 : 52;
  const seg = ms / weeks;
  return Array.from({ length: Math.min(weeks, 12) }, (_, i) => ({
    label: format(new Date(startCur.getTime() + i * seg), range === '1m' ? "'M'w" : 'MMM', { locale: id }),
    startCur: new Date(startCur.getTime() + i * seg),
    endCur: new Date(startCur.getTime() + (i + 1) * seg),
    startPrev: new Date(startPrev.getTime() + i * seg),
    endPrev: new Date(startPrev.getTime() + (i + 1) * seg),
  }));
}

function buildBarSegments(range: Range, startCur: Date, now: Date): { label: string; start: Date; end: Date }[] {
  // 1 Hari: jam 00:00 hingga 24:00 hari ini (24 segmen per jam)
  if (range === '1d') {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    return Array.from({ length: 24 }, (_, i) => ({
      label: i % 3 === 0 ? `${String(i).padStart(2,'0')}` : '',
      start: new Date(todayStart.getTime() + i * 3600000),
      end: new Date(todayStart.getTime() + (i + 1) * 3600000),
    }));
  }
  if (range === 'kemarin') {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const yesterdayStart = new Date(todayStart.getTime() - 86400000);
    return Array.from({ length: 24 }, (_, i) => ({
      label: i % 3 === 0 ? `${String(i).padStart(2,'0')}` : '',
      start: new Date(yesterdayStart.getTime() + i * 3600000),
      end: new Date(yesterdayStart.getTime() + (i + 1) * 3600000),
    }));
  }
  if (range === '7d') {
    return Array.from({ length: 7 }, (_, i) => ({
      label: format(subDays(now, 6 - i), 'EEE', { locale: id }),
      start: subDays(now, 6 - i),
      end: subDays(now, 5 - i),
    }));
  }
  if (range === '1m') {
    return Array.from({ length: 4 }, (_, i) => ({
      label: `M${i + 1}`,
      start: new Date(startCur.getTime() + i * 7 * 86400000),
      end: new Date(startCur.getTime() + (i + 1) * 7 * 86400000),
    }));
  }
  const months = range === '3m' ? 3 : range === '6m' ? 6 : range === '1y' ? 12 : range === '2y' ? 24 : range === '5y' ? 60 : 120;
  const shown = Math.min(months, 12);
  return Array.from({ length: shown }, (_, i) => ({
    label: format(subMonths(now, shown - 1 - i), 'MMM', { locale: id }),
    start: subMonths(now, shown - 1 - i),
    end: subMonths(now, shown - 2 - i),
  }));
}

function SimpleBar({ data }: { data: BarPoint[] }) {
  const max = Math.max(...data.map(d => d.pesan), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1px', height: '120px', width: '100%', padding: '0 1px' }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', height: '100%', justifyContent: 'flex-end' }}>
          {d.pesan > 0 && <span style={{ fontSize: '9px', color: '#94a3b8' }}>{d.pesan}</span>}
          <div style={{ width: '100%', borderRadius: '3px 3px 0 0', backgroundColor: d.pesan > 0 ? '#2563eb' : '#e2e8f0', height: `${Math.max((d.pesan / max) * 85, 2)}%`, minHeight: '2px' }} />
          <span style={{ fontSize: '9px', color: '#94a3b8', textAlign: 'center', width: '100%', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{d.name}</span>
        </div>
      ))}
    </div>
  );
}

function RevenueBar({ data }: { data: ChartPoint[] }) {
  const max = Math.max(...data.map(d => d.current), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1px', height: '120px', width: '100%', padding: '0 1px' }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', height: '100%', justifyContent: 'flex-end' }}>
          {d.current > 0 && <span style={{ fontSize: '9px', color: '#94a3b8' }}>{d.current >= 1000 ? `${Math.round(d.current/1000)}k` : d.current}</span>}
          <div style={{ width: '100%', borderRadius: '3px 3px 0 0', backgroundColor: d.current > 0 ? '#2563eb' : '#e2e8f0', height: `${Math.max((d.current / max) * 85, 2)}%`, minHeight: '2px' }} />
          <span style={{ fontSize: '9px', color: '#94a3b8', textAlign: 'center', width: '100%', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{d.name}</span>
        </div>
      ))}
    </div>
  );
}

export function Dashboard({ className }: { className?: string }) {
  const { orders, fetchOrders, conversations, fetchConversations, setActiveTab, setActiveConversationId } = useAppStore();
  const [range, setRange] = useState<Range>('1d');
  const [cur, setCur] = useState<PeriodData>({ revenue: 0, orders: 0, chats: 0, contacts: 0, messages: 0, botChats: 0, manualChats: 0, chart: [] });
  const [prev, setPrev] = useState<PeriodData>({ revenue: 0, orders: 0, chats: 0, contacts: 0, messages: 0, botChats: 0, manualChats: 0, chart: [] });
  const [barChart, setBarChart] = useState<BarPoint[]>([]);
  const [recentChats, setRecentChats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [contactOrderSummary, setContactOrderSummary] = useState<{name: string, paid: number, done: number, count: number, paidTotal: number, doneTotal: number, conversation_id: string | null}[]>([]);

  useEffect(() => { fetchOrders(); fetchConversations(); }, []);
  const convModeKey = conversations.map(c => c.id + c.mode).join(',');
  useEffect(() => { compute(); }, [range, orders, convModeKey]);

  const compute = useCallback(async () => {
    setLoading(true);
    const now = new Date();
    const { startCur, startPrev } = getDateRange(range);

    // End boundary for kemarin and 1d (today ends at now, kemarin ends at today 00:00)
    const endCur = (range === 'kemarin')
      ? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 0, 0, 0)
      : new Date();
    // Orders
    const ordCur = orders.filter(o => new Date(o.created_at) >= startCur && new Date(o.created_at) < endCur);
    const ordPrev = orders.filter(o => new Date(o.created_at) >= startPrev && new Date(o.created_at) < startCur);
    const revCur = ordCur.filter(o => o.status === 'Done').reduce((s, o) => s + o.total, 0);
    const revPrev = ordPrev.filter(o => o.status === 'Done').reduce((s, o) => s + o.total, 0);

    // Contacts
    const { count: ctCur } = await supabase.from('contacts').select('*', { count: 'exact', head: true }).gte('created_at', startCur.toISOString()).lt('created_at', endCur.toISOString());
    const { count: ctPrev } = await supabase.from('contacts').select('*', { count: 'exact', head: true }).gte('created_at', startPrev.toISOString()).lt('created_at', startCur.toISOString());

    // Messages
    const { count: msgCur } = await supabase.from('messages').select('*', { count: 'exact', head: true }).gte('created_at', startCur.toISOString()).lt('created_at', endCur.toISOString());
    const { count: msgPrev } = await supabase.from('messages').select('*', { count: 'exact', head: true }).gte('created_at', startPrev.toISOString()).lt('created_at', startCur.toISOString());

    // Conversations
    const { data: convCur } = await supabase.from('conversations').select('id,mode').gte('last_message_at', startCur.toISOString()).lt('last_message_at', endCur.toISOString());
    const { data: convPrev } = await supabase.from('conversations').select('id').gte('last_message_at', startPrev.toISOString()).lt('last_message_at', startCur.toISOString());

    // Revenue chart + Bar chart - SAME segments (buildBarSegments) so labels match
    const barSegs = buildBarSegments(range, startCur, now);
    const chart: ChartPoint[] = barSegs.map(seg => {
      const oCur = orders.filter(o => o.status === 'Done' && new Date(o.created_at) >= seg.start && new Date(o.created_at) < seg.end).reduce((s, o) => s + o.total, 0);
      return { name: seg.label, current: oCur, prev: 0 };
    });
    const barData = await Promise.all(barSegs.map(async seg => {
      const { count: msgs } = await supabase.from('messages').select('*', { count: 'exact', head: true }).gte('created_at', seg.start.toISOString()).lt('created_at', seg.end.toISOString());
      return { name: seg.label, pesan: msgs || 0 };
    }));

    // Recent chats
    const { data: recent } = await supabase.from('conversations').select('*, contacts(name)').order('last_message_at', { ascending: false }).limit(5);

    // Mode Chat: use ALL conversations from store for real-time accuracy
    const allBotChats = conversations.filter(c => c.mode === 'bot').length;
    const allManualChats = conversations.filter(c => c.mode === 'manual').length;
    setCur({ revenue: revCur, orders: ordCur.filter((o: any) => o.status === 'Done').length, chats: convCur?.length || 0, contacts: ctCur || 0, messages: msgCur || 0, botChats: allBotChats, manualChats: allManualChats, chart });
    setPrev({ revenue: revPrev, orders: ordPrev.filter((o: any) => o.status === 'Done').length, chats: convPrev?.length || 0, contacts: ctPrev || 0, messages: msgPrev || 0, botChats: 0, manualChats: 0, chart: [] });
    setBarChart(barData);
    setRecentChats(recent || []);
    setContactOrderSummary(Object.values(
      ordCur.reduce((acc: any, o: any) => {
        const name = (o as any)?.contacts?.name || 'Unknown';
        if (!acc[name]) acc[name] = { name, paid: 0, done: 0, count: 0, paidTotal: 0, doneTotal: 0, conversation_id: (o as any).conversation_id || null };
        if (o.status === 'Paid') { acc[name].paid++; acc[name].paidTotal += (o as any).total || 0; }
        if (o.status === 'Done') { acc[name].done++; acc[name].doneTotal += (o as any).total || 0; }
        acc[name].count++;
        return acc;
      }, {})
    ) as {name: string, paid: number, done: number, count: number}[]);
    setLoading(false);
  }, [range, orders, conversations.length]);


  const startDate = format(new Date(Date.now() - getRangeMs(range)), 'dd MMM yyyy');
  const endDate = format(new Date(), 'dd MMM yyyy');

  return (
    <div className={cn('flex-1 overflow-y-auto bg-slate-50 p-4 md:p-6 custom-scrollbar', className)}>
      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <div className="flex flex-col gap-2 mb-4 md:mb-6">
          <h1 className="text-xl font-bold text-slate-800">Overview</h1>
          <p className="text-slate-400 text-xs">{startDate} — {endDate}</p>
          <div className="flex bg-white rounded-xl p-1 shadow-sm border border-slate-200 overflow-x-auto gap-0.5" style={{ scrollbarWidth: 'none' }}>
            {(Object.entries(RANGE_LABELS) as [Range, string][]).map(([r, label]) => (
              <button key={r} onClick={() => setRange(r)}
                className={cn('px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap flex-shrink-0',
                  range === r ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'
                )}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* === RESPONSIVE GRID LAYOUT === */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">

          {/* Stat cards - 6 cards, 2 per row on mobile, fill columns on bigger screens */}
          {[
            { label: 'Total Revenue', Icon: DollarSign, color: 'bg-emerald-100 text-emerald-600', val: formatCurrency(cur.revenue), cur: cur.revenue, prev: prev.revenue, sub: null },
            { label: 'Total Orders', Icon: Package, color: 'bg-blue-100 text-blue-600', val: cur.orders, cur: cur.orders, prev: prev.orders, sub: null },
            { label: 'Active Chats', Icon: MessageSquare, color: 'bg-purple-100 text-purple-600', val: cur.chats, cur: cur.chats, prev: prev.chats, sub: `${cur.botChats} bot · ${cur.manualChats} manual` },
            { label: 'New Contacts', Icon: UserPlus, color: 'bg-amber-100 text-amber-600', val: cur.contacts, cur: cur.contacts, prev: prev.contacts, sub: 'kontak terdaftar' },
            { label: 'Pesan Masuk', Icon: TrendingUp, color: 'bg-indigo-100 text-indigo-600', val: cur.messages, cur: cur.messages, prev: prev.messages, sub: 'total pesan' },
            { label: 'Mode Bot', Icon: Bot, color: 'bg-emerald-100 text-emerald-600', val: cur.botChats, cur: cur.botChats, prev: 0, sub: `${cur.manualChats} manual` },
          ].map(({ label, Icon, color, val, cur: c, prev: p, sub }) => (
            <div key={label} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center', color)}><Icon size={18} /></div>
                <StatBadge cur={c} prev={p} />
              </div>
              <p className="text-slate-500 text-xs font-medium mb-1">{label}</p>
              <h3 className={cn('text-2xl font-bold', loading ? 'text-slate-200' : 'text-slate-800')}>{loading ? '—' : val}</h3>
              {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
            </div>
          ))}

          {/* Revenue Chart - same bar style as Aktivitas Pesan */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm md:col-span-2">
            <h3 className="font-bold text-slate-800 text-sm mb-1">Revenue</h3>
            <p className="text-[10px] text-slate-400 mb-3">Total pendapatan per periode</p>
            {loading
              ? <div style={{ height: '160px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#cbd5e1', fontSize: '13px' }}>Memuat...</div>
              : <RevenueBar data={cur.chart} />
            }
          </div>

          {/* Aktivitas Pesan */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="font-bold text-slate-800 text-sm mb-1">Aktivitas Pesan</h3>
            <p className="text-[10px] text-slate-400 mb-3">Jumlah pesan per periode</p>
            {loading
              ? <div style={{ height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#cbd5e1', fontSize: '13px' }}>Memuat...</div>
              : <SimpleBar data={barChart} />
            }
          </div>

          {/* Mode Chat */}
          {(() => {
            const totalMode = cur.botChats + cur.manualChats;
            const botPct = totalMode > 0 ? Math.round(cur.botChats / totalMode * 100) : 0;
            const manPct = totalMode > 0 ? Math.round(cur.manualChats / totalMode * 100) : 0;
            return (
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                <h3 className="font-bold text-slate-800 text-sm mb-1">Mode Chat</h3>
                <p className="text-[10px] text-slate-400 mb-3">Total {totalMode} percakapan aktif</p>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="flex items-center gap-1 text-slate-600"><Bot size={12} /> Bot</span>
                      <span className="font-semibold text-slate-800">{cur.botChats} ({botPct}%)</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${botPct}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="flex items-center gap-1 text-slate-600"><User size={12} /> Manual</span>
                      <span className="font-semibold text-slate-800">{cur.manualChats} ({manPct}%)</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-400 rounded-full transition-all duration-500" style={{ width: `${manPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Status Order */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <h3 className="font-bold text-slate-800 text-sm mb-3">Status Order</h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wide mb-1.5">Belum Selesai</p>
              {contactOrderSummary.filter(ci => ci.paid > 0).length === 0 ? (
                <p className="text-xs text-slate-400 py-2">Kosong</p>
              ) : (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                  {contactOrderSummary.filter(ci => ci.paid > 0).map((cItem, idx) => (
                    <div key={idx} className="text-xs border border-amber-100 rounded-lg p-1.5 bg-amber-50">
                      <p className="font-semibold text-slate-700 truncate">{cItem.name}</p>
                      <p className="text-slate-400 text-[10px]">{cItem.paid}x · Rp {cItem.paidTotal.toLocaleString('id-ID')}</p>
                      {cItem.conversation_id && (
                        <button onClick={() => { setActiveConversationId(cItem.conversation_id as string); setActiveTab('chat'); }} className="mt-1 text-blue-600 hover:text-blue-800 text-[10px] font-medium">→ Lihat Chat</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="text-[10px] font-bold text-green-600 uppercase tracking-wide mb-1.5">Selesai</p>
              {contactOrderSummary.filter(ci => ci.done > 0).length === 0 ? (
                <p className="text-xs text-slate-400 py-2">Kosong</p>
              ) : (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                  {contactOrderSummary.filter(ci => ci.done > 0).map((cItem, idx) => (
                    <div key={idx} className="text-xs border border-green-100 rounded-lg p-1.5 bg-green-50">
                      <p className="font-semibold text-slate-700 truncate">{cItem.name}</p>
                      <p className="text-slate-400 text-[10px]">{cItem.done}x · Rp {cItem.doneTotal.toLocaleString('id-ID')}</p>
                      {cItem.conversation_id && (
                        <button onClick={() => { setActiveConversationId(cItem.conversation_id as string); setActiveTab('chat'); }} className="mt-1 text-green-600 hover:text-green-800 text-[10px] font-medium">→ Lihat Chat</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Chat Terbaru - full width */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden md:col-span-2 xl:col-span-3">
            <div className="p-4 border-b border-slate-100"><h3 className="font-bold text-slate-800 text-sm">Chat Terbaru</h3></div>
            <div className="divide-y divide-slate-50">
              {recentChats.length === 0
                ? <div className="px-4 py-8 text-center text-slate-400 text-xs">Belum ada chat</div>
                : recentChats.map((c) => (
                  <div key={c.id} className="px-4 py-3 flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{c.contacts?.name || 'Unknown'}</p>
                      <p className="text-xs text-slate-400 truncate">{c.last_message || 'Belum ada pesan'}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0 ml-2">
                      <span className={cn('px-2 py-0.5 text-[10px] font-medium rounded-full', c.mode === 'bot' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700')}>
                        {c.mode === 'bot' ? 'Bot' : 'Manual'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {c.last_message_at ? format(new Date(c.last_message_at), 'dd MMM HH:mm', { locale: id }) : ''}
                      </span>
                    </div>
                  </div>
                ))
              }
            </div>
          </div>

        </div>{/* end grid */}

      </div>
    </div>
  );
}
