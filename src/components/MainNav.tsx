import { useState } from 'react';
import { MessageSquare, LayoutGrid, BarChart2, Settings, X } from 'lucide-react';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';

export function MainNav({ className }: { className?: string }) {
  const { activeTab, setActiveTab } = useAppStore();
  const [showSettings, setShowSettings] = useState(false);

  return (
    <>
      <div className={cn("w-16 bg-blue-700 flex flex-col items-center py-4 justify-between", className)}>
        <div className="flex flex-col items-center gap-8">
          <div className="flex items-center justify-center w-full py-2 mt-2">
            <span className="text-white font-black text-xl tracking-widest" style={{ writingMode: 'vertical-rl', textOrientation: 'mixed', transform: 'rotate(180deg)' }}>
              VINTECH
            </span>
          </div>
          <nav className="flex flex-col gap-4">
            <button
              onClick={() => setActiveTab('chat')}
              className={cn("p-3 rounded-xl transition-colors", activeTab === 'chat' ? "bg-blue-600 text-white" : "text-blue-200 hover:bg-blue-600 hover:text-white")}
            >
              <MessageSquare size={24} />
            </button>
            <button
              onClick={() => setActiveTab('crm')}
              className={cn("p-3 rounded-xl transition-colors", activeTab === 'crm' ? "bg-blue-600 text-white" : "text-blue-200 hover:bg-blue-600 hover:text-white")}
            >
              <LayoutGrid size={24} />
            </button>
            <button
              onClick={() => setActiveTab('dashboard')}
              className={cn("p-3 rounded-xl transition-colors", activeTab === 'dashboard' ? "bg-blue-600 text-white" : "text-blue-200 hover:bg-blue-600 hover:text-white")}
            >
              <BarChart2 size={24} />
            </button>
          </nav>
        </div>
        <button
          onClick={() => setShowSettings(true)}
          className="p-3 rounded-xl text-blue-200 hover:bg-blue-600 hover:text-white transition-colors"
          title="Pengaturan"
        >
          <Settings size={24} />
        </button>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <>
          <div className="fixed inset-0 bg-black/50 z-50" onClick={() => setShowSettings(false)} />
          <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 bg-white rounded-2xl z-50 shadow-2xl max-w-sm mx-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Settings size={18} className="text-blue-600" />
                <h2 className="text-lg font-bold text-slate-800">Pengaturan</h2>
              </div>
              <button onClick={() => setShowSettings(false)} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-full">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Informasi Aplikasi</p>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Versi</span>
                    <span className="font-medium text-slate-700">v22</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Platform</span>
                    <span className="font-medium text-slate-700">WhatsApp CRM</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Perusahaan</span>
                    <span className="font-medium text-slate-700">CV Pratama Mulia Jaya</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Koneksi</p>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">Supabase</span>
                    <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
                      <span className="w-2 h-2 bg-emerald-500 rounded-full" /> Terhubung
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">WhatsApp (Evolution)</span>
                    <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
                      <span className="w-2 h-2 bg-emerald-500 rounded-full" /> Terhubung
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 rounded-xl p-3 border border-blue-100 text-xs text-blue-700 text-center">
                Vintech CRM — CV Pratama Mulia Jaya
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
