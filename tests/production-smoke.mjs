import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = process.env;
assert.ok(url && key, 'Set the Supabase URL and publishable key.');
const connect = () => createClient(url, key, { auth: { persistSession: false } });
const expectData = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
const anonymous = connect();
const ids = [];

try {
  assert.ok((await anonymous.rpc('my_exchanges')).error);
  const unauthorizedCatalog = await anonymous.functions.invoke('catalog', { body: { query: 'audifonos' } });
  assert.equal(unauthorizedCatalog.error?.context?.status, 401);
  const invalidRegistration = await anonymous.functions.invoke('register', { body: { username: 'x', password: 'short' } });
  assert.equal(invalidRegistration.error?.context?.status, 400);

  const accounts = [];
  const signupEmail = 'qa-' + randomBytes(8).toString('hex') + '@example.com';
  for (const label of ['Organizador', 'Ana', 'Luis', 'Externo']) {
    const client = connect();
    const username = 'qa' + randomBytes(7).toString('hex');
    const email = label === 'Organizador' ? signupEmail : undefined;
    const password = randomBytes(24).toString('hex');
    expectData(await anonymous.functions.invoke('register', { body: { username, password, email } }));
    const loginEmail = username + '@mi-santa-secreto.invalid';
    const { user } = expectData(await client.auth.signInWithPassword({ email: loginEmail, password }));
    ids.push(user.id);
    accounts.push({ client, id: user.id, label });
    if (label === 'Organizador') {
      assert.equal(user.email, loginEmail);
      const duplicates = [
        [{ username: username.toUpperCase(), password }, /usuario ya está en uso/],
        [{ username: username + '-other', password, email: signupEmail.toUpperCase() }, /correo ya está vinculado/],
      ];
      for (const [body, message] of duplicates) {
        const response = await anonymous.functions.invoke('register', { body });
        assert.equal(response.error?.context?.status, 409, String(message) + " " + (response.error?.message ?? "accepted"));
        assert.match((await response.error.context.json()).error, message);
      }
      const rejected = await connect().auth.signInWithPassword({ email: loginEmail, password: password + 'wrong' });
      assert.ok(rejected.error);
    }
  }
  const [owner, ana, luis, outsider] = accounts;
  const members = [owner, ana, luis];
  const id = expectData(await owner.client.rpc('create_exchange', {
    p_name: 'Production QA', p_budget: 30, p_date: '2026-12-24', p_member: owner.label,
  }));
  const view = (account) => account.client.rpc('exchange_view', { p_id: id });
  const draw = (account) => account.client.rpc('draw_exchange', { p_id: id });
  const { invite } = expectData(await view(owner));
  const duplicateName = await ana.client.rpc('join_exchange', { p_invite: invite, p_name: '  oRGANIZADOR  ' });
  assert.equal(duplicateName.error?.code, '23505');
  expectData(await ana.client.rpc('create_exchange', {
    p_name: 'Production QA second exchange', p_budget: 30, p_date: '2026-12-24', p_member: owner.label,
  }));
  for (const account of [ana, luis]) {
    assert.equal(expectData(await account.client.rpc('join_exchange', { p_invite: invite, p_name: account.label })), id);
  }
  assert.ok((await view(outsider)).error);
  assert.ok((await draw(ana)).error);
  for (const table of ['exchanges', 'members', 'gifts', 'assignments', 'exclusions']) {
    assert.ok((await owner.client.from(table).select('*')).error, table);
  }
  assert.ok((await owner.client.from('assignments').delete().eq('exchange_id', id)).error);
  assert.ok((await owner.client.rpc('reserve_registration')).error);

  const exclusion = (account, recipient, enabled) => account.client.rpc('set_exclusion', {
    p_id: id, p_giver: owner.id, p_recipient: recipient.id, p_enabled: enabled,
  });
  assert.ok((await exclusion(ana, luis, true)).error);
  expectData(await exclusion(owner, ana, true));
  expectData(await exclusion(owner, luis, true));
  assert.match((await draw(owner)).error?.message, /No hay sorteo posible/);
  for (const account of members) {
    const data = expectData(await view(account));
    assert.equal(data.drawn, false);
    assert.equal(data.recipient, null);
    expectData(await account.client.rpc('add_gift', {
      p_id: id, p_name: account.label, p_url: 'https://sv.siman.com/', p_price: 5, p_note: '',
    }));
  }
  expectData(await exclusion(owner, luis, false));
  const results = await Promise.all([draw(owner), draw(owner)]);
  assert.equal(results.filter(({ error }) => !error).length, 1);
  assert.match(results.find(({ error }) => error).error.message, /ya realizado/);
  const recipients = new Set();
  for (const account of members) {
    const data = expectData(await view(account));
    assert.notEqual(data.recipient, account.id);
    assert.equal(data.drawn, true);
    assert.equal(data.invite, account === owner ? invite : null);
    assert.deepEqual(new Set(data.gifts.map(gift => gift.user_id)), new Set([account.id, data.recipient]));
    const assignedGift = data.gifts.find(gift => gift.user_id === data.recipient);
    expectData(await account.client.rpc('delete_gift', { p_gift: assignedGift.id }));
    assert.ok(expectData(await view(account)).gifts.some(gift => gift.id === assignedGift.id));
    recipients.add(data.recipient);
  }
  assert.equal(recipients.size, members.length);
  assert.equal(expectData(await view(owner)).recipient, luis.id);
  assert.ok((await outsider.client.rpc('join_exchange', { p_invite: invite, p_name: outsider.label })).error);
  const { products } = expectData(await owner.client.functions.invoke('catalog', { body: { query: 'audifonos' } }));
  assert.ok(products.length > 0);
  assert.ok(products.every(product => new URL(product.url).hostname === 'sv.siman.com'));
  const ownGift = expectData(await view(owner)).gifts.find(gift => gift.user_id === owner.id);
  expectData(await owner.client.rpc('delete_gift', { p_gift: ownGift.id }));
  assert.ok(!expectData(await view(owner)).gifts.some(gift => gift.id === ownGift.id));
  expectData(await owner.client.auth.signOut({ scope: 'local' }));
  assert.ok((await view(owner)).error);
  console.log(`Production API smoke passed, including ${products.length} live SIMAN results.`);
} finally {
  console.log('Disposable QA account IDs for project-admin cleanup:', JSON.stringify(ids));
}
