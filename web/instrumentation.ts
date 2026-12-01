export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.SUPABASE_DNS_OVER_HTTPS === 'true') {
    const { installDohDispatcher } = await import('./lib/net/doh-dispatcher');
    installDohDispatcher(['supabase.co', 'supabase.in']);
    console.info('[civicsense] Resolving Supabase hosts via DNS-over-HTTPS');
  }
}
