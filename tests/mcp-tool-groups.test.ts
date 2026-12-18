import { describe, expect, it } from 'vitest';
import { MCP_TOOL_GROUPS, createCodeHost, selectToolDefinitions, toolDefinitions } from '../apps/mcp/host.mjs';

describe('MCP tool groups (P33)', () => {
  it('assigns every MCP tool to at least one group and has no unknown tool names', () => {
    const allDefined = new Set(toolDefinitions.map(d => d.name));
    const covered = new Set<string>();
    for (const [group, names] of Object.entries(MCP_TOOL_GROUPS)) {
      expect(names.length, `group ${group} is non-empty`).toBeGreaterThan(0);
      for (const name of names) {
        expect(allDefined.has(name), `group ${group} references existing tool ${name}`).toBe(true);
        covered.add(name);
      }
    }
    const orphans = [...allDefined].filter(name => !covered.has(name));
    expect(orphans).toEqual([]);
  });

  it('filters host definitions by toolGroups and rejects unknown groups', async () => {
    expect(selectToolDefinitions(undefined)).toHaveLength(toolDefinitions.length);
    expect(selectToolDefinitions('all')).toHaveLength(toolDefinitions.length);
    const coreOnly = selectToolDefinitions('core');
    expect(coreOnly.length).toBe(MCP_TOOL_GROUPS.core.length);
    expect(coreOnly.length).toBeLessThan(toolDefinitions.length / 2);

    const coreAndCode = selectToolDefinitions(['core', 'code']);
    expect(coreAndCode.length).toBe(MCP_TOOL_GROUPS.core.length + MCP_TOOL_GROUPS.code.length);

    expect(() => selectToolDefinitions('core,nonexistent')).toThrow(/Unknown MCP tool group "nonexistent"/);

    const host = await createCodeHost({ toolGroups: ['core'] });
    try {
      expect(host.definitions.map(d => d.name)).toEqual(coreOnly.map(d => d.name));
      const model = await host.call('cad_get_model');
      expect(model.revision).toBe(1);
    } finally {
      await host.dispose();
    }
  });
});
