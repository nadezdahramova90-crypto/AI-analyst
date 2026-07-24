const level = process.env.NODE_ENV === 'production' ? 'info' : 'debug';

const fmt = (lvl, msg, meta = {}) => {
  const ts = new Date().toISOString();
  const extra = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
  return `[${ts}] [${lvl.toUpperCase()}] ${msg}${extra}`;
};

export const logger = {
  debug: (msg, meta) => level === 'debug' && console.log(fmt('debug', msg, meta)),
  info:  (msg, meta) => console.log(fmt('info', msg, meta)),
  warn:  (msg, meta) => console.warn(fmt('warn', msg, meta)),
  error: (msg, meta) => console.error(fmt('error', msg, meta)),
};