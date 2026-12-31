// Offers the tools of agent.mjs to Claude Code (Model Context Protocol, JSON lines on stdin and stdout).
//   node tools/security/mcp.mjs <checkout> [--write]
import { createInterface } from 'node:readline';
import { READ_TOOLS, WRITE_TOOLS } from './agent.mjs';

const [root, write] = process.argv.slice(2);
const tools = [...READ_TOOLS, ...(write === '--write' ? WRITE_TOOLS : [])];

const methods = {
  initialize: ({ protocolVersion }) => ({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'holdline', version: '1.0.0' } }),
  ping: () => ({}),
  'tools/list': () => ({ tools: tools.map(([t]) => t) }),
  async 'tools/call'({ name, arguments: input = {} }) {
    try {
      const work = tools.find(([t]) => t.name === name)?.[1];
      if (!work) throw new Error(`no tool ${name}`);
      return { content: [{ type: 'text', text: String(await work(root, input)) || '(empty)' }] };
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: `${e.message}\n${e.stderr ?? ''}`.trim().slice(0, 4000) }] };
    }
  },
};

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue; // a notification
  const reply = methods[method] ? { result: await methods[method](params ?? {}) } : { error: { code: -32601, message: `no method ${method}` } };
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...reply })}\n`);
}
