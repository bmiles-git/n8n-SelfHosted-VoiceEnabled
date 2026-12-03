const { pool } = require('./db');

function mountCrmRoutes(app, deps) {
  const { auth } = deps;

  app.get('/contacts', auth, async (req, res) => {
    const q = req.query.q;
    let sql = 'SELECT * FROM contacts';
    const params = [];
    if (q) {
      sql += ' WHERE name ILIKE $1 OR $1 = ANY(phones) OR $1 = ANY(emails)';
      params.push('%' + q + '%');
    }
    sql += ' ORDER BY name NULLS LAST LIMIT 50';
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  });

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

  app.get('/contacts/:id/timeline', auth, async (req, res) => {
    const interactions = await pool.query(
      'SELECT * FROM interactions WHERE contact_id = $1 ORDER BY timestamp DESC LIMIT 15',
      [req.params.id]
    );
    res.json({ interactions: interactions.rows });
  });

  app.post('/contacts/:id/interactions', auth, async (req, res) => {
    const { type, snippet } = req.body;
    const { rows } = await pool.query(
      'INSERT INTO interactions (contact_id, type, snippet) VALUES ($1,$2,$3) RETURNING *',
      [req.params.id, type || 'note', snippet]
    );
    res.json(rows[0]);
  });
}

module.exports = { mountCrmRoutes };
