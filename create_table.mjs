const SUPABASE_URL = 'https://zazwnxzwfnsetkfzbual.supabase.co';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InphendueHp3Zm5zZXRrZnpidWFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTUwMjMsImV4cCI6MjExMzU5MTAyM30.bmd6Qw4kIwZtrtlg_To1upmet40O3bAyTUK_23FJZLg';

async function createTable() {
  try {
    const sql = "CREATE TABLE IF NOT EXISTS memoria_conversa (telefone TEXT PRIMARY KEY, memoria JSONB NOT NULL DEFAULT '{}'::jsonb, atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW())";
    
    const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/exec_sql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': ANON_KEY,
        'Authorization': 'Bearer ' + ANON_KEY
      },
      body: JSON.stringify({ sql })
    });
    console.log('Status:', res.status);
    const texto = await res.text();
    console.log('Resposta:', texto.substring(0, 500));
  } catch(e) {
    console.log('Erro:', e.message);
  }
}

createTable();
