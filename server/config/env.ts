export interface EnvConfig {
  port: number;
  nodeEnv: string;
  isProd: boolean;
  dbPath: string;
  adminPasscode: string;
  allowedOrigins: string[];
}

export function getEnvConfig(): EnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const rawOrigins = process.env.ALLOWED_ORIGINS?.trim() || '';
  return {
    port: Number(process.env.PORT) || 3000,
    nodeEnv,
    isProd: nodeEnv === 'production',
    dbPath: process.env.DB_PATH?.trim() || 'rupeeledger.db',
    adminPasscode: process.env.ADMIN_PASSCODE?.trim() || '',
    allowedOrigins: rawOrigins
      ? rawOrigins.split(',').map((s) => s.trim()).filter(Boolean)
      : [],
  };
}
