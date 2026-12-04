-- The provider's own id for a domain, kept apart from ours (#309). `id` was the
-- provider's id, so a domain couldn't move to another provider without being
-- disconnected, which deletes its addresses. From now on `id` never changes and
-- only this column follows the provider.
ALTER TABLE domains ADD COLUMN provider_domain_id TEXT;
UPDATE domains SET provider_domain_id = id WHERE provider_domain_id IS NULL;
