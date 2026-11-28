import { createClient } from 'npm:@supabase/supabase-js@2';
import { toProduct } from './product.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return respond({ error: 'Método inválido' }, 405);

  try {
    const token = request.headers.get('Authorization')?.replace(/^Bearer /i, '');
    if (!token) return respond({ error: 'Inicia sesión' }, 401);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return respond({ error: 'Inicia sesión' }, 401);

    const { query } = await request.json();
    if (typeof query !== 'string' || query.trim().length < 2 || query.length > 100) {
      return respond({ error: 'Búsqueda inválida' }, 400);
    }
    const url = new URL('https://sv.siman.com/api/catalog_system/pub/products/search');
    url.searchParams.set('ft', query.trim());
    url.searchParams.set('_from', '0');
    url.searchParams.set('_to', '49');
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw Error('Catálogo no disponible');
    const records = await response.json();
    if (!Array.isArray(records)) throw Error('Formato inesperado');
    return respond({ products: records.map(toProduct).filter(Boolean) });
  } catch {
    return respond({ error: 'No se pudo consultar SIMAN. Usa la búsqueda externa o agrega un enlace.' }, 502);
  }
});
