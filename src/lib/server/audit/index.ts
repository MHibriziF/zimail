import { createD1AuditRepository } from './repository';
import { createAuditService, type AuditService } from './service';

export type { AuditRepository, NewAuditEntry } from './repository';
export { createD1AuditRepository } from './repository';
export { createAuditService, type AuditService, type AuditPage, type AuditTarget } from './service';

type PlatformLike = App.Platform | undefined | null;

/** Composition root for routes. */
export function getAuditService(platform: PlatformLike): AuditService {
	const db = platform?.env.DB;
	if (!db) throw new Error('Database unavailable');
	return createAuditService(createD1AuditRepository(db));
}
