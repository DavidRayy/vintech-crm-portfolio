import { MessageSquare, LayoutGrid, BarChart2 } from 'lucide-react';
import { useAppStore } from '../store';
import { cn } from '../lib/utils';

export function BottomNav({ className }: { className?: string }) {
  const { activeTab, setActiveTab } = useAppStore();

  return (
    <div className={cn("fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)] flex justify-around items-center h-16", className)}>
      <button
        onClick={() => setActiveTab('chat')}
        className={cn("flex flex-col items-center justify-center w-full h-full", activeTab === 'chat' ? "text-blue-600" : "text-slate-400")}
      >
        <MessageSquare size={20} />
        <span className="text-[10px] mt-1 font-medium">Chats</span>
      </button>
      <button
        onClick={() => setActiveTab('crm')}
        className={cn("flex flex-col items-center justify-center w-full h-full", activeTab === 'crm' ? "text-blue-600" : "text-slate-400")}
      >
        <LayoutGrid size={20} />
        <span className="text-[10px] mt-1 font-medium">CRM</span>
      </button>
      <button
        onClick={() => setActiveTab('dashboard')}
        className={cn("flex flex-col items-center justify-center w-full h-full", activeTab === 'dashboard' ? "text-blue-600" : "text-slate-400")}
      >
        <BarChart2 size={20} />
        <span className="text-[10px] mt-1 font-medium">Overview</span>
      </button>
    </div>
  );
}
