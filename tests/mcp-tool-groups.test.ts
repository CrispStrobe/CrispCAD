import { describe, expect, it } from 'vitest';
import { setLocale } from '@brickwright/cad-core';
import { MCP_TOOL_GROUPS, createCodeHost, selectToolDefinitions, suggestMcpFix, toolDefinitions } from '../apps/mcp/host.mjs';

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

  it('returns an actionable localized fix for every MCP tool error (P33 with P24)', () => {
    setLocale('en');
    expect(suggestMcpFix('cad_create_code_object', Object.assign(new Error('Unexpected token'), { line: 3, column: 7 }))).toContain('line 3, column 7');
    expect(suggestMcpFix('cad_run_commands', new Error('Expected revision 4'))).toContain('cad_get_model');
    expect(suggestMcpFix('cad_run_commands', new Error('This change would lose body A'))).toContain('acceptLoss');
    expect(suggestMcpFix('cad_run_commands', new Error('Request cancelled'))).toContain('--command-seconds');
    expect(suggestMcpFix('cad_get_code_object', new Error('Unknown object id'))).toContain('cad_get_model');
    expect(suggestMcpFix('cad_render', new Error('Invalid views'))).toContain('cad_render');
    expect(suggestMcpFix('cad_import_step', new Error('ENOENT: no such file'))).toContain('file path');
    expect(suggestMcpFix('cad_inspect', Object.assign(new Error('boom'), { fix: 'Custom fix hint.' }))).toBe('Custom fix hint.');
    expect(suggestMcpFix('cad_inspect', new Error('Unexpected failure'))).toContain('cad_inspect');

    setLocale('de');
    try {
      expect(suggestMcpFix('cad_run_commands', new Error('Expected revision 4'))).toContain('expectedRevision');
      expect(suggestMcpFix('cad_create_code_object', Object.assign(new Error('Syntax'), { line: 2, column: 5 }))).toContain('Zeile 2, Spalte 5');
    } finally {
      setLocale('en');
    }
  });
});
