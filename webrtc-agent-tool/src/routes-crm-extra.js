const { pool } = require('./db');
const { crmPage } = require('./crm-page');

function mountCrmExtra(app, deps) {
  const { auth } = deps;

  app.get('/crm', (req, res) => res.send(crmPage()));

  app.post('/contacts', auth, async (req, res) => {
    const { name, phones, emails, notes } = req.body;
    const { rows } = await pool.query(
      'INSERT INTO contacts (name, phones, emails, notes) VALUES ($1,$2,$3,$4) RETURNING *',
      [name || null, phones || [], emails || [], notes || null]
    );
    res.json(rows[0]);
  });

  app.patch('/contacts/:id', auth, async (req, res) => {
    const { name, phones, emails, notes } = req.body;
    const { rows } = await pool.query(
      `UPDATE contacts SET
         name = COALESCE($2, name),
         phones = COALESCE($3, phones),
         emails = COALESCE($4, emails),
         notes = COALESCE($5, notes)
       WHERE id = $1 RETURNING *`,
      [req.params.id, name, phones, emails, notes]
    );
    if (!rows[0]) return res.status(404).json({ error: 'not found' });
    res.json(rows[0]);
  });
}

module.exports = { mountCrmExtra };
