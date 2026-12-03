const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contacts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT,
      phones TEXT[],
      emails TEXT[],
      tags TEXT[],
      custom_fields JSONB DEFAULT '{}',
      notes TEXT,
      last_contacted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS calls (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id UUID REFERENCES contacts(id),
      room TEXT,
      direction TEXT,
      type TEXT,
      started_at TIMESTAMPTZ DEFAULT now(),
      ended_at TIMESTAMPTZ,
      duration_seconds INT,
      status TEXT,
      metadata JSONB DEFAULT '{}',
      agent_or_workflow TEXT
    );

    CREATE TABLE IF NOT EXISTS call_notes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      call_id UUID REFERENCES calls(id),
      content TEXT,
      structured JSONB,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS interactions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id UUID REFERENCES contacts(id),
      type TEXT,
      timestamp TIMESTAMPTZ DEFAULT now(),
      subject TEXT,
      snippet TEXT,
      external_link TEXT,
      direction TEXT,
      metadata JSONB DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS channels (
      name TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'default',
      type TEXT DEFAULT 'room',
      pinned BOOLEAN DEFAULT false,
      last_seen TIMESTAMPTZ DEFAULT now(),
      PRIMARY KEY (name, user_id)
    );

    ALTER TABLE channels ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT 'default';
  `);
  console.log(JSON.stringify({ level: 'info', event: 'db_initialized' }));
}

module.exports = { pool, init };
