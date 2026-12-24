import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppStore } from './store';
import { useRealtime } from './hooks/useRealtime';
import { Sidebar } from './components/Sidebar';
import { ChatPanel } from './components/ChatPanel';
import { CRMBoard } from './components/CRMBoard';
import { Dashboard } from './components/Dashboard';
import { BottomNav } from './components/BottomNav';
import { MainNav } from './components/MainNav';
import { cn } from './lib/utils';

export default function App() {
  const { activeTab, activeConversationId, fetchConversations, fetchContacts, fetchOrders, migrateCRMStages } = useAppStore();

  useEffect(() => {
    fetchConversations();
    fetchContacts();
    fetchOrders();
    // Migrasi label CRM untuk semua kontak lama
    migrateCRMStages();
  }, []);

  useRealtime();

  const isChatActive = activeTab === 'chat';
  const hideBottomNav = isChatActive && activeConversationId !== null;

  return (
    <div
      className="flex overflow-hidden text-slate-800 font-sans"
      style={{ height: '100dvh', width: '100vw' }}
    >
      {/* Desktop Sidebar Nav */}
      <MainNav className="hidden md:flex flex-shrink-0" />

      {/* Main */}
      <main className={cn(
        'flex-1 flex overflow-hidden',
        !hideBottomNav && 'pb-16 md:pb-0'
      )}>
        <AnimatePresence mode="wait">

          {isChatActive && (
            <motion.div key="chat"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 w-full h-full flex overflow-hidden">
              <Sidebar className={cn(
                'flex-shrink-0 h-full',
                'w-full md:w-80 lg:w-96',
                activeConversationId ? 'hidden md:flex' : 'flex'
              )} />
              <ChatPanel className={cn(
                'flex-1 h-full overflow-hidden',
                !activeConversationId ? 'hidden md:flex' : 'flex'
              )} />
            </motion.div>
          )}

          {activeTab === 'crm' && (
            <motion.div key="crm"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 w-full h-full flex flex-col overflow-hidden">
              <CRMBoard />
            </motion.div>
          )}

          {activeTab === 'dashboard' && (
            <motion.div key="dashboard"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 w-full h-full flex flex-col overflow-hidden">
              <Dashboard />
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* Bottom Nav mobile */}
      {!hideBottomNav && <BottomNav className="md:hidden" />}
    </div>
  );
}
