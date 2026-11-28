import { createClient } from 'npm:@supabase/supabase-js@2';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
};

const reply = (error: string, status: number) =>
  new Response(JSON.stringify({ error }), { status, headers });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return reply('Método inválido.', 405);

  try {
    // Bound the request before parsing it, including requests with no Content-Length.
    const reader = request.body?.getReader();
    if (!reader) return reply('Solicitud inválida.', 400);
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) {
        await reader.cancel();
        return reply('Solicitud demasiado grande.', 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    const { email, username, password, allowDuplicateUsername } = JSON.parse(body + decoder.decode()) ?? {};
    // Email is optional. Accounts can verify an address later.
    if (email !== undefined && (typeof email !== 'string' || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+[.][^\s@]+$/.test(email) || /[.]invalid$/i.test(email))) {
      return reply('Ingresa un correo válido.', 400);
    }

    if (typeof username !== 'string' || !/^[A-Za-z0-9_-]{5,30}$/.test(username) ||
        typeof password !== 'string' || password.length < 12 ||
        new TextEncoder().encode(password).length > 72) {
      return reply('Usa un usuario de 5–30 caracteres y una contraseña de 12 caracteres o más (máximo 72 bytes).', 400);
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const { data: allowed, error: quotaError } = await admin.rpc('reserve_registration');
    if (quotaError) return reply('El registro no está disponible. Intenta más tarde.', 503);
    if (!allowed) return reply('Se alcanzó el límite de registros. Intenta más tarde.', 429);
    const preferredLogin = username.toLowerCase();
    let login = preferredLogin;
    for (let attempt = 0; attempt < 3; attempt++) {
      const reservation = await admin.rpc('registration_login_reserved', { p_login: login });
      if (reservation.error) return reply('El registro no está disponible. Intenta más tarde.', 503);
      if (!reservation.data) {
        const { error } = await admin.auth.admin.createUser({
          email: login + '@mi-santa-secreto.invalid',
          password,
          email_confirm: true,
          app_metadata: { login_id: login, registration_username: username },
        });
        if (!error) {
          return new Response(JSON.stringify({ ok: true, login }), { status: 201, headers });
        }
        // A concurrent registration can claim the login after the availability check.
        const conflict = await admin.rpc('registration_login_reserved', { p_login: login });
        if (conflict.error || !conflict.data) {
          return reply('El registro no está disponible. Intenta más tarde.', 503);
        }
      }
      if (allowDuplicateUsername !== true) return reply('Ese nombre de usuario ya está en uso.', 409);
      const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
      login = preferredLogin.slice(0, 17) + '-' + suffix;
    }
    return reply('No pudimos generar un usuario de acceso. Intenta otra vez.', 503);
  } catch {
    return reply('Solicitud inválida.', 400);
  }
});
