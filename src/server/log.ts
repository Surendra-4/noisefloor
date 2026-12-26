import 'server-only';

/** `level`, `event` and `time` are the logger's own. */
type LogFields = Record<string, string | number | boolean | null> & { level?: never; event?: never; time?: never };

/**
 * One JSON line per event, so the host's log search can filter on a field. `event` is a stable
 * snake_case name. Fields never carry personal or secret data: no email or IP addresses, tokens,
 * prompts or model replies. An error goes in as `safeErrorSummary(err)`, never as its message.
 */
function write(level: 'info' | 'warn' | 'error', event: string, fields?: LogFields): void {
  console[level](JSON.stringify({ level, event, time: new Date().toISOString(), ...fields }));
}

export const log = {
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  error: (event: string, fields?: LogFields) => write('error', event, fields),
};
