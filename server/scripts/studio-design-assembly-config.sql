-- Design-level assembly/visual config. The ten approved base configurations
-- share construction methods but differ by hanging category and finish, so the
-- assembly config must live on the base design (method-level config remains as
-- a fallback for methods used outside a configured design).
ALTER TABLE studio_base_designs
  ADD COLUMN IF NOT EXISTS assembly_config JSONB;
