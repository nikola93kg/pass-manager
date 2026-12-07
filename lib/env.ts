export function getAppOrigin(): string {
  const value = process.env.VAULT_APP_ORIGIN ??
    (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : '');
  const parsed = new URL(value);
  const localDevelopment = process.env.NODE_ENV !== 'production' &&
    parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (parsed.origin !== value || (parsed.protocol !== 'https:' && !localDevelopment)) {
    throw new Error('VAULT_APP_ORIGIN must be a canonical HTTPS origin.');
  }
  return parsed.origin;
}
