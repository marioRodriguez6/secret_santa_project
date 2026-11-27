import { createClient } from 'npm:@supabase/supabase-js@2';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (status: number) => new Response(null, { status, headers });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401);

  const client = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return reply(401);
  if (!user.email_confirmed_at || !user.email || /[.]invalid$/i.test(user.email)) {
    return reply(403);
  }

  const apiKey = Deno.env.get('BREVO_RECEIPT_API_KEY');
  const sender = Deno.env.get('BREVO_RECEIPT_SENDER');
  if (!apiKey || !sender) return reply(503);

  const receipts = client.from('verification_receipts');
  const { error: claimError } = await receipts.insert({ user_id: user.id });
  if (claimError?.code === '23505') return reply(204);
  if (claimError) return reply(503);

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: JSON.stringify({
        sender: { email: sender, name: 'Mi Amigo secreto' },
        to: [{ email: user.email }],
        subject: 'Tu cuenta de Mi Amigo secreto ya está verificada',
        textContent: 'Confirmamos que verificaste tu correo. Ya puedes iniciar sesión con él y cambiar tu contraseña desde Cuenta.',
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return reply(204);
    // Release the claim only when Brevo explicitly rejected the request.
    if (response.status >= 400 && response.status < 500) {
      await receipts.delete().eq('user_id', user.id);
    }
    return reply(502);
  } catch {
    // The provider might have accepted the email before the connection failed.
    return reply(502);
  }
});
