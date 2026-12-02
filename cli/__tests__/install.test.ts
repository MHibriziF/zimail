import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Relative imports that survive to runtime: `import type` lines are erased by bun. */
function runtimeImports(file: string): string[] {
	const source = readFileSync(file, 'utf8');
	const imports = [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'/gms)].map((match) => match[1]);
	return imports.map((path) => resolve(dirname(file), path));
}

/** Every file `quickinbox` loads, starting from its entry point. */
function cliFiles(): string[] {
	const seen = new Set<string>();
	const queue = [join(ROOT, 'cli/main.ts')];
	while (queue.length > 0) {
		const file = queue.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		queue.push(...runtimeImports(file));
	}
	return [...seen].map((file) => relative(ROOT, file).replaceAll('\\', '/')).sort();
}

test('the installer downloads every file the CLI imports, each to its repo-relative place', () => {
	const script = readFileSync(join(ROOT, 'scripts/install.sh'), 'utf8');
	const files = cliFiles();
	assert.ok(files.includes('cli/export.ts'));
	assert.ok(files.includes('src/lib/server/providers/smtp/mime.ts'));
	for (const file of files) {
		assert.ok(script.includes(`download "$RAW/${file}"`), `install.sh does not download ${file}`);
	}
});
