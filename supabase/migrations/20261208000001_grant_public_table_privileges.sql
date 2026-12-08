-- Grant table, sequence, and default privileges on public schema to service_role and authenticated.
-- RLS policies still enforce per-row tenant isolation for authenticated users;
-- service_role bypasses RLS for Edge Functions (owner-signup, staff-create, wa-otp-*, etc.).

grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;

grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant all privileges on tables to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

grant execute on function public.get_public_bill(text) to anon, authenticated, service_role;

