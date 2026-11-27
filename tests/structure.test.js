import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
const sql=readFileSync(new URL('../supabase/schema.sql',import.meta.url),'utf8');
test('assignment uniqueness and self-assignment constraints exist',()=>{assert.match(sql,/primary key\(exchange_id,giver\), unique\(exchange_id,recipient\), check\(giver<>recipient\)/)});
test('all five tables enable RLS',()=>{for(const table of ['exchanges','members','gifts','assignments','exclusions'])assert.ok(sql.includes(`alter table public.${table} enable row level security`))});
test('draw locks exchange and rejects repeat draws',()=>{assert.match(sql,/where id=p_id for update/);assert.match(sql,/Sorteo ya realizado/)});
test('private view scopes assignment and wishlist reads',()=>{assert.match(sql,/giver=auth.uid\(\)/);assert.match(sql,/user_id=auth.uid\(\) or user_id=r/)});
test('PWA manifest points to existing icons',()=>{const m=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));assert.equal(m.display,'standalone');for(const i of m.icons)assert.ok(existsSync('public'+i.src))});
