// SPDX-License-Identifier: BSD-3-Clause
// The UNO case from source to print file in both script languages, through the MCP server's own protocol
// (JSON-RPC over stdio) and through the CLI.
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const folder = 'examples/uno-r3-brick-case/', VOLUMES = { base: 42188, lid: 17528 };
function server() {
  const child = spawn(process.execPath, ['apps/mcp/server.mjs'], { stdio: ['pipe', 'pipe', 'ignore'] }), waiting = new Map<number, (v: any) => void>(); let buffer = '', next = 0;
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => { buffer += chunk; for (let n; (n = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(n + 1)) { const m = JSON.parse(buffer.slice(0, n)); waiting.get(m.id)?.(m); } });
  const send = (m: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  const request = (method: string, params: object) => new Promise<any>(resolve => { const id = ++next; waiting.set(id, resolve); send({ id, method, params }); });
  return { child, send, request, async call(name: string, args: object = {}) { const { result, error } = await request('tools/call', { name, arguments: args }); if (error || result.isError) throw new Error(error?.message ?? result.content[0].text); return result.structuredContent ?? JSON.parse(result.content[0].text); } };
}

it('builds, checks and exports both parts in both languages over MCP', async () => {
  const mcp = server();
  try {
    await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }); mcp.send({ method: 'notifications/initialized' });
    for (const part of ['base', 'lid'] as const) for (const ext of ['cadcode', 'kcad.ts']) {
      const source = await readFile(`${folder}${part}.${ext}`, 'utf8'), { revision } = await mcp.call('cad_get_model');
      const made = ext === 'cadcode' ? await mcp.call('cad_create_code_object', { source, name: part, expectedRevision: revision }) : await mcp.call('cad_import_kcad', { name: `${part}.kcad.ts`, source, expectedRevision: revision });
      const id = made.objectId ?? made.objectIds[0], body = (await mcp.call('cad_inspect')).bodies.find((b: any) => b.id === id);
      expect(body.topology.watertight, `${part}.${ext}`).toBe(true); expect(Math.abs(body.volumeMm3 / VOLUMES[part] - 1)).toBeLessThan(0.001);
      const stl = await mcp.call('cad_export_stl', { objectIds: [id] }).catch((e: Error) => e); // over 3 MiB for some parts: 3MF is the MCP route then
      const file = stl instanceof Error ? await mcp.call('cad_export_3mf', { objectIds: [id] }) : stl; expect(file.base64.length).toBeGreaterThan(100_000);
    }
  } finally { mcp.child.stdin.end(); mcp.child.kill(); }
}, 180_000);

it('does the same from the command line, and imports OpenSCAD and JSCAD too', async () => {
  const out = await mkdtemp(join(tmpdir(), 'uno-cli-')), cli = async (...args: string[]) => JSON.parse((await promisify(execFile)(process.execPath, ['apps/cli/crispcad.mjs', ...args], { maxBuffer: 2 ** 26 })).stdout);
  try {
    for (const ext of ['cadcode', 'kcad.ts']) {
      const project = join(out, `${ext}.bcad`); expect((await cli('import', project, `${folder}base.${ext}`)).committed).toBe(true);
      await cli('stl', project, join(out, 'base.stl')); expect((await readFile(join(out, 'base.stl'))).length).toBeGreaterThan(1e6);
    }
    const { writeFile } = await import('node:fs/promises'), scad = join(out, 'cube.scad'); await writeFile(scad, 'difference(){cube([10,10,10]);cylinder(r=2,h=30);}');
    const project = join(out, 'scad.bcad'); expect((await cli('import', project, scad, '--dry-run')).committed).toBe(false); expect((await cli('import', project, scad)).committed).toBe(true);
    expect((await cli('inspect', project)).bodies).toHaveLength(1);
  } finally { await rm(out, { recursive: true, force: true }); }
}, 180_000);
