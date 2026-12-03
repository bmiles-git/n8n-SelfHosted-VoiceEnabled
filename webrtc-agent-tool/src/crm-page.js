function crmPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contacts</title>
<style>
  body { font-family:system-ui; background:#f8fafc; margin:0; padding:1rem; }
  .wrap { max-width:720px; margin:0 auto; }
  .card { background:white; border:1px solid #e2e8f0; border-radius:12px; padding:1rem; margin-bottom:1rem; }
  input, textarea { width:100%; padding:.5rem; margin:.3rem 0; border:1px solid #e2e8f0; border-radius:6px; }
  button { background:#0ea5e9; color:white; border:none; padding:.5rem 1rem; border-radius:6px; cursor:pointer; }
  .row { padding:.6rem 0; border-bottom:1px solid #f1f5f9; cursor:pointer; }
  .row:hover { background:#f8fafc; }
  a { color:#0ea5e9; }
</style>
</head>
<body>
<div class="wrap">
  <p><a href="/">← Dashboard</a></p>
  <h2>Contacts</h2>
  <div class="card">
    <input id="apiKey" type="password" placeholder="API key" onchange="saveKey()">
    <input id="q" placeholder="Search name or phone" oninput="load()">
  </div>
  <div class="card">
    <h3>Add / Edit</h3>
    <input id="cid" type="hidden">
    <input id="name" placeholder="Name">
    <input id="phone" placeholder="Phone">
    <input id="email" placeholder="Email">
    <textarea id="notes" placeholder="Notes" rows="2"></textarea>
    <button onclick="save()">Save</button>
    <button onclick="clearForm()" style="background:#64748b">Clear</button>
  </div>
  <div class="card" id="list"></div>
</div>
<script>
let apiKey = localStorage.getItem('voiceApiKey') || '';
document.getElementById('apiKey').value = apiKey;
function saveKey() { apiKey = document.getElementById('apiKey').value.trim(); localStorage.setItem('voiceApiKey', apiKey); load(); }
function headers() { return apiKey ? { 'x-api-key': apiKey, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }; }
function clearForm() { ['cid','name','phone','email','notes'].forEach(id => document.getElementById(id).value = ''); }
function fill(c) {
  document.getElementById('cid').value = c.id;
  document.getElementById('name').value = c.name || '';
  document.getElementById('phone').value = (c.phones||[])[0] || '';
  document.getElementById('email').value = (c.emails||[])[0] || '';
  document.getElementById('notes').value = c.notes || '';
}
async function load() {
  const q = document.getElementById('q').value.trim();
  const r = await fetch('/contacts' + (q ? '?q=' + encodeURIComponent(q) : ''), { headers: headers() });
  const rows = await r.json();
  document.getElementById('list').innerHTML = rows.map(c =>
    '<div class="row" onclick=\'fill('+JSON.stringify(c)+')\'><b>'+(c.name||'(no name)')+'</b><br><small>'+(c.phones||[]).join(', ')+'</small></div>'
  ).join('') || '<div>No contacts</div>';
}
async function save() {
  const id = document.getElementById('cid').value;
  const body = {
    name: document.getElementById('name').value.trim(),
    phones: [document.getElementById('phone').value.trim()].filter(Boolean),
    emails: [document.getElementById('email').value.trim()].filter(Boolean),
    notes: document.getElementById('notes').value.trim()
  };
  const url = id ? '/contacts/' + id : '/contacts';
  const method = id ? 'PATCH' : 'POST';
  await fetch(url, { method, headers: headers(), body: JSON.stringify(body) });
  clearForm();
  load();
}
load();
</script>
</body></html>`;
}

module.exports = { crmPage };
