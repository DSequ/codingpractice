-- One row per book per signed-in viewer. `data` is the client's Book JSON;
-- deletions are kept as tombstones so other devices learn about them.
create table if not exists books (
  owner text not null,
  id text not null,
  data jsonb,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  primary key (owner, id)
);
