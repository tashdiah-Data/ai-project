// Tests for the governance panel's tool-request rows in index.html (internship.STORY-000).
// Run: node --test tests/
//
// The pure block between the <governance-pure> markers is loaded from the page itself,
// so these tests exercise the code the browser runs, not a copy of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const pageHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const pureBlock = pageHtml.match(/\/\/ <governance-pure>[^\n]*\n([\s\S]*?)\/\/ <\/governance-pure>/);
if (!pureBlock) throw new Error('index.html has no <governance-pure> block');
const context = {};
vm.runInNewContext(pureBlock[1] + '\nthis.api = { isToolRequest, toolRequestCells, TOOL_REQUEST_RULE };', context);
const { isToolRequest, toolRequestCells, TOOL_REQUEST_RULE } = context.api;

// Phrases that would state or imply that filing (or approving) a request granted the tool.
const GRANT_CLAIMS = [/\bgranted\b(?! only)/i, /\bhas access\b/i, /\benabled\b/i, /\bnow available\b/i];
// Every cell except in_tools_granted, which is the one place allowed to name the grant list.
const requestCellsText = (cells) => [cells.what, cells.status, cells.proposed_by, cells.decided_by, cells.decided_at].join(' | ');

test('an approved tool request with no grant still reads as not granted', () => {
  const cells = toolRequestCells(
    { type: 'tool_request', tool_name: 'internship_admin_api_read', status: 'approved', proposed_by: 'tash', decided_by: 'Dhee', decided_at: '2026-12-01' },
    [],
  );
  assert.equal(cells.in_tools_granted, 'no: agent.tools_granted does not list internship_admin_api_read');
  for (const claim of GRANT_CLAIMS) assert.doesNotMatch(requestCellsText(cells), claim);
});

test('a pending tool request shows nobody has decided and no grant', () => {
  const cells = toolRequestCells({ type: 'tool_request', tool_name: 'sandbox_database_read', status: 'pending', proposed_by: 'tash' }, []);
  assert.equal(cells.decided_by, 'nobody has decided');
  assert.equal(cells.decided_at, 'nobody has decided');
  assert.match(cells.in_tools_granted, /^no: /);
});

test('the grant column says yes only when agent.tools_granted lists the tool', () => {
  const cells = toolRequestCells({ type: 'tool_request', tool_name: 'sandbox_database_read', status: 'approved' }, ['sandbox_database_read']);
  assert.equal(cells.in_tools_granted, 'yes: agent.tools_granted lists sandbox_database_read');
});

test('a malformed request (no tool, no status) says so instead of guessing', () => {
  const cells = toolRequestCells({ type: 'tool_request', id: 'req-1' }, ['sandbox_database_read']);
  assert.equal(cells.what, 'req-1');
  assert.equal(cells.status, 'not recorded');
  assert.equal(cells.in_tools_granted, 'cannot tell: the request names no tool');
});

test('tools_granted that is missing or not a list never yields a grant', () => {
  for (const toolsGranted of [undefined, null, 'sandbox_database_read', {}]) {
    const cells = toolRequestCells({ type: 'tool_request', tool_name: 'sandbox_database_read', status: 'approved' }, toolsGranted);
    assert.match(cells.in_tools_granted, /^no: /);
  }
});

test('the rule shown above the tool table says filing grants nothing', () => {
  assert.match(TOOL_REQUEST_RULE, /Filing a tool request grants nothing/);
  assert.match(TOOL_REQUEST_RULE, /agent\.tools_granted/);
});

test('tool and change requests are told apart by type', () => {
  assert.equal(isToolRequest({ type: 'tool_request' }), true);
  assert.equal(isToolRequest({ kind: 'TOOL' }), true);
  assert.equal(isToolRequest({ type: 'change_request' }), false);
  assert.equal(isToolRequest({}), false);
  assert.equal(isToolRequest(null), false);
});

test('the real snapshot: every tool request in agent-domain.json renders without a grant claim', () => {
  const d = JSON.parse(readFileSync(new URL('../.colaberry/agent-domain.json', import.meta.url), 'utf8'));
  const granted = d.agent && Array.isArray(d.agent.tools_granted) ? d.agent.tools_granted : [];
  const toolRequests = (d.governance && Array.isArray(d.governance.requests) ? d.governance.requests : []).filter(isToolRequest);
  for (const r of toolRequests) {
    const cells = toolRequestCells(r, granted);
    for (const claim of GRANT_CLAIMS) assert.doesNotMatch(requestCellsText(cells), claim);
    if (!granted.includes(r.tool_name || r.tool)) assert.doesNotMatch(cells.in_tools_granted, /^yes/);
  }
});
