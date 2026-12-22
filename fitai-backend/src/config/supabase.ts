import { createClient } from '@supabase/supabase-js';
import { env } from './env';

const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

// Service-role client: bypasses row-level security. Server-side use only.
export const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, options);

// A fresh client per call, so a session is never shared between requests.
export const newAnonClient = () => createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, options);