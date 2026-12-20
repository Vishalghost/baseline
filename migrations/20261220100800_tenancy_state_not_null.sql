-- Fix: `state in (...)` is NULL (so the CHECK passes) when state is null, which let a US tenancy through with
-- no state. Require a state explicitly for the US.
alter table public.tenancies drop constraint tenancies_market_check;
alter table public.tenancies add constraint tenancies_market_check check (
  (country = 'IN' and currency = 'INR' and state is null)
  or (
    country = 'US' and currency = 'USD' and state is not null and state in (
      'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME',
      'MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI',
      'SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'
    )
  )
);
