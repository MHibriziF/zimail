-- Where replies to mail from this address should go (#296), e.g. a no-reply@
-- address pointing at support@. NULL means no Reply-To header at all.
ALTER TABLE addresses ADD COLUMN reply_to TEXT;
