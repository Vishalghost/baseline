-- Follow-up from `local db lint --level performance`: one SELECT policy per table for tenancies and
-- inspections (a landlord and a tenant are two kinds of member of the same row), and an index on every
-- foreign key column that had none.

drop policy "tenancies_select_landlord" on public.tenancies;
drop policy "tenancies_select_tenant" on public.tenancies;
create policy "tenancies_select_member" on public.tenancies for select
  to authenticated using (
    landlord_id = (select auth.uid()) or tenant_id = (select auth.uid())
  );

drop policy "inspections_select_landlord" on public.inspections;
drop policy "inspections_select_tenant" on public.inspections;
create policy "inspections_select_member" on public.inspections for select
  to authenticated using (
    tenancy_id in (
      select t.id from public.tenancies t
      where t.landlord_id = (select auth.uid()) or t.tenant_id = (select auth.uid())
    )
  );

create index inspections_recorder_idx on public.inspections (recorder_id);
create index invites_accepted_by_idx on public.invites (accepted_by);
create index invites_created_by_idx on public.invites (created_by);
create index issue_events_by_user_idx on public.issue_events (by_user_id);
