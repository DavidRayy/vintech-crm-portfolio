export type Contact = {
  id: string;
  name: string;
  phone: string;        // format: "628xxx@s.whatsapp.net"
  platform: string;     // "whatsapp"
  crm_stage: string;    // "New" | "Contacted" | "Closing" | "Pelanggan Lama"
  total_spent: number;
  total_orders: number;
  notes: string;
  created_at: string;
};

export type Conversation = {
  id: string;
  contact_id: string;
  platform: string;
  status: string;
  mode: 'bot' | 'manual';
  last_message: string;
  last_message_at: string;
  unread_count: number;
  created_at: string;
  contacts?: Contact;   // joined from Supabase
};

export type Message = {
  id: string;
  conversation_id: string;
  sender: 'customer' | 'agent' | 'bot';
  content: string;
  created_at: string;
  wa_status?: 'sent' | 'delivered' | 'read' | 'deleted' | 'bot_deleted' | null;
  wa_message_id?: string | null;
  media_url?: string | null;
  media_type?: 'image' | 'audio' | 'video' | 'document' | null;
};

export type Order = {
  id: string;
  order_number: string;
  contact_id: string;
  status: string;        // "Paid" | "Pending" | "Shipped"
  total: number;
  notes: string;
  created_at: string;
  contacts?: { name: string };
};
