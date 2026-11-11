-- Food screen, simplified: one agreed total per meal (what we owe the restaurant),
-- instead of headcount × price per head + extras.
alter table meals add column if not exists cost numeric(12, 2) check (cost is null or cost >= 0);
