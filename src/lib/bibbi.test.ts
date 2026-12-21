import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BibbiRequestError,
  bibbiTurnUrl,
  createConversation,
  parseCitations,
  readNdjson,
  runToolCall,
  saveBibbiSettings,
} from './bibbi';

vi.mock('@/lib/apiKeys', () => ({ getBackendApiBaseUrl: () => 'https://api.example/api/v1' }));

const ndjsonResponse = (pieces: string[]) => new Response(new ReadableStream({
  start(controller) {
    const encoder = new TextEncoder();
    for (const piece of pieces) controller.enqueue(encoder.encode(piece));
    controller.close();
  },
}), { headers: { 'content-type': 'application/x-ndjson' } });

afterEach(() => vi.unstubAllGlobals());

describe('bibbiTurnUrl', () => {
  it('is the relay beside the API, not under /api/v1', () => {
    expect(bibbiTurnUrl()).toBe('https://api.example/bibbi/turn');
  });
});

describe('readNdjson', () => {
  it('yields one event per line, even when a line is split across chunks', async () => {
    const lines = ['{"type":"start","conversation_id":"c1"}\n{"type":"te', 'xt","delta":"hi"}\n', '{"type":"done","message_id":"m1","usage":null}\n'];
    const events = [];
    for await (const event of readNdjson(ndjsonResponse(lines))) events.push(event);
    expect(events).toEqual([
      { type: 'start', conversation_id: 'c1' },
      { type: 'text', delta: 'hi' },
      { type: 'done', message_id: 'm1', usage: null },
    ]);
  });

  it('reads a last line without a trailing newline', async () => {
    const events = [];
    for await (const event of readNdjson(ndjsonResponse(['{"type":"text","delta":"a"}']))) events.push(event);
    expect(events).toEqual([{ type: 'text', delta: 'a' }]);
  });
});

describe('parseCitations', () => {
  it('splits text around [[item:…]] markers, with an optional place', () => {
    expect(parseCitations('maps win [[item:abc-1]] and [[item:def-2|p.4]].')).toEqual([
      'maps win ', { itemId: 'abc-1' }, ' and ', { itemId: 'def-2', where: 'p.4' }, '.',
    ]);
    expect(parseCitations('no citations')).toEqual(['no citations']);
  });
});

describe('API calls', () => {
  it('send the session token and JSON, and return data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: 'c1', title: '', vault_id: 'v1' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const convo = await createConversation('tok', 'v1');
    expect(convo.id).toBe('c1');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example/api/v1/bibbi/conversations');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ vault_id: 'v1' });
  });

  it('throw a BibbiRequestError with the API code, message and details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'reasoning_effort_unsupported', message: 'nope', details: { x: 1 } } }), { status: 422 })));
    const error = await saveBibbiSettings('tok', { provider: 'openai', model: 'm', reasoning_effort: 'xhigh' }).catch((e) => e);
    expect(error).toBeInstanceOf(BibbiRequestError);
    expect(error).toMatchObject({ status: 422, code: 'reasoning_effort_unsupported', message: 'nope', details: { x: 1 } });
  });

  it('run a tool call by conversation and call id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { tool_call_id: 'call_1', name: 'list_vaults', ok: true, summary: 'listing_vaults' } })));
    vi.stubGlobal('fetch', fetchMock);
    expect((await runToolCall('tok', 'c1', 'call_1')).summary).toBe('listing_vaults');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example/api/v1/bibbi/conversations/c1/tool-calls/call_1');
  });
});
