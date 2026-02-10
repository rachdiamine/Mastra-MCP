create table if not exists tickets (
  id bigint primary key generated always as identity,
  zoho_ticket_id text not null unique,
  ticket_number text,
  raw_payload jsonb not null,
  reduced_payload jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_tickets_zoho_id on tickets(zoho_ticket_id);
create index if not exists idx_tickets_number on tickets(ticket_number);

create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger tickets_updated_at
  before update on tickets
  for each row execute function update_updated_at();
