interface LogFields {
  event: string;
  userId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  code?: string;
  detail?: string;
}

export function logInfo(fields: LogFields): void {
  if (process.env.NODE_ENV === 'test') return;
  console.log(JSON.stringify({ level: 'info', ts: new Date().toISOString(), ...fields }));
}

export function logError(fields: LogFields): void {
  if (process.env.NODE_ENV === 'test') return;
  console.error(JSON.stringify({ level: 'error', ts: new Date().toISOString(), ...fields }));
}
