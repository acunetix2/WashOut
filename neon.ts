import { defineConfig } from '@neon/config/v1';

const required = (name: string) => ({ value: process.env[name], required: true as const });
const optional = (name: string): Record<string, string> => (process.env[name] ? { [name]: process.env[name] } : {});
// Read when `neon deploy --env <file>` runs. The file holds real passwords, so it is never committed.
export default defineConfig({
  functions: {
    api: {
      name: 'WashOut API',
      source: './api/src/function.ts',
      runtime: 'nodejs24',
      // The first address stays: apps already on phones and Paystack still call it.
      customDomains: ['api.aventorgo.xyz', 'api.washout.online'],
      env: {
        NODE_ENV: 'production',
        // Neon's own DATABASE_URL opens the "neondb" database. Our tables are in "washout".
        DATABASE_URL: required('NEON_DATABASE_URL'),
        AUTH_SECRET: required('AUTH_SECRET'),
        PUBLIC_URL: 'https://api.aventorgo.xyz',
        // Checked on the live address: Neon adds the caller's real address last, so a faked one is ignored.
        TRUST_PROXY: '1',
        PROXY_SECRET: required('PROXY_SECRET'),
        ...optional('SUPPORT_PHONE'),
        ...optional('GOOGLE_CLIENT_IDS'),
        SMS_PROVIDER: 'mobilesasa',
        MOBILESASA_API_TOKEN: required('MOBILESASA_API_TOKEN'),
        MOBILESASA_SENDER_ID: required('MOBILESASA_SENDER_ID'),
        ...optional('PAYSTACK_SECRET_KEY'),
        ...optional('PAYSTACK_WEBHOOK_SECRET'),
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: required('RESEND_API_KEY'),
        EMAIL_FROM: 'WashOut <updates@washout.aventorgo.xyz>',
        R2_ACCOUNT_ID: required('R2_ACCOUNT_ID'),
        R2_ACCESS_KEY_ID: required('R2_ACCESS_KEY_ID'),
        R2_SECRET_ACCESS_KEY: required('R2_SECRET_ACCESS_KEY'),
        R2_BUCKET: required('R2_BUCKET'),
        R2_PUBLIC_URL: 'https://media.washout.online',
      },
    },
  },
});
