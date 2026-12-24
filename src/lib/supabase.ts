import { createClient } from '@supabase/supabase-js';
import { SB_URL, SB_KEY } from '../config';

// Use placeholder values if environment variables are not set to prevent app crash
const supabaseUrl = SB_URL || 'https://placeholder.supabase.co';
const supabaseKey = SB_KEY || 'placeholder-key';

export const supabase = createClient(supabaseUrl, supabaseKey);

