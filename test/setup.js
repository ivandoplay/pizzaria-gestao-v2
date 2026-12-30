// This flag is intentionally limited to Node's synthetic test harness.
// Supabase Edge Functions run in Deno and never receive this bypass.
process.env.NODE_ENV = "test";
process.env.PF_TEST_SYNTHETIC_DATA = "true";
