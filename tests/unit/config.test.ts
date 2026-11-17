// devvit.json checks this session cannot get from `devvit upload`: the
// published schema, and every endpoint it names being a real route.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/server/app';
import { isRecord } from '../../src/shared/schema';

const root = fileURLToPath(new URL('../../', import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(`${root}${path}`, 'utf8'));

const config = readJson('devvit.json');
const schema = readJson('tools/devvit-config.schema.json');
// Referenced by the config schema (payments products). Vendored next to it.
const productsSchema = readJson('tools/devvit-products.schema.json');

const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

/** Every /internal/ endpoint named anywhere in devvit.json. */
const endpoints = (): string[] => {
  const c = record(config);
  const found: string[] = [];
  const menu = record(c.menu);
  if (Array.isArray(menu.items)) {
    for (const item of menu.items) {
      const endpoint = record(item).endpoint;
      if (typeof endpoint === 'string') found.push(endpoint);
    }
  }
  for (const value of Object.values(record(c.forms))) {
    if (typeof value === 'string') found.push(value);
  }
  for (const value of Object.values(record(c.triggers))) {
    if (typeof value === 'string') found.push(value);
  }
  for (const task of Object.values(record(record(c.scheduler).tasks))) {
    const endpoint = typeof task === 'string' ? task : record(task).endpoint;
    if (typeof endpoint === 'string') found.push(endpoint);
  }
  return found;
};

describe('devvit.json', () => {
  it('matches the published config schema', () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    ajv.addSchema(record(productsSchema));
    const validate = ajv.compile(record(schema));
    const valid = validate(config);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });

  it('only names endpoints the Hono app actually serves', () => {
    const served = new Set(
      app.routes.filter((r) => r.method === 'POST').map((r) => r.path)
    );
    const named = endpoints();
    expect(named.length).toBeGreaterThan(8);
    for (const endpoint of named) {
      expect(endpoint.startsWith('/internal/'), endpoint).toBe(true);
      expect(served.has(endpoint), endpoint).toBe(true);
    }
  });

  it('points every entrypoint at an HTML file that exists', () => {
    const entrypoints = record(record(record(config).post).entrypoints);
    for (const [name, value] of Object.entries(entrypoints)) {
      const entry = record(value).entry;
      expect(typeof entry, name).toBe('string');
      expect(existsSync(`${root}src/client/${String(entry)}`), name).toBe(true);
    }
  });

  it('has a 1024x1024 PNG app icon', () => {
    const icon = record(record(config).marketingAssets).icon;
    expect(typeof icon).toBe('string');
    const png = readFileSync(`${root}${String(icon)}`);
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1024);
    expect(png.readUInt32BE(20)).toBe(1024);
    expect(png.length).toBeLessThanOrEqual(500 * 1024);
  });
});
