import 'dotenv/config';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(5000),

    SUPABASE_URL: z.string().url(),
    SUPABASE_ANON_KEY: z.string().min(1),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

    // Secret used to hash OTP codes (any random string, 32+ characters)
    OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 characters'),

    // console = print OTP codes in the terminal (development only)
    // smtp    = any SMTP server (Gmail app password works locally; blocked on Render's free plan)
    // brevo   = Brevo HTTPS API (works everywhere, including Render's free plan)
    MAIL_TRANSPORT: z.enum(['console', 'smtp', 'brevo']).default('console'),
    MAIL_FROM: z.string().default('FitAI <no-reply@fitai.app>'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    BREVO_API_KEY: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV === 'production' && v.MAIL_TRANSPORT === 'console') {
      ctx.addIssue({ code: 'custom', path: ['MAIL_TRANSPORT'], message: 'must be "smtp" or "brevo" in production' });
    }
    if (v.MAIL_TRANSPORT === 'smtp' && (!v.SMTP_HOST || !v.SMTP_USER || !v.SMTP_PASS)) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'SMTP_HOST, SMTP_USER and SMTP_PASS are required' });
    }
    if (v.MAIL_TRANSPORT === 'brevo' && !v.BREVO_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['BREVO_API_KEY'], message: 'BREVO_API_KEY is required' });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:');
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;