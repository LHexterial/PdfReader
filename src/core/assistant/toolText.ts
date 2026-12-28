import type { ChatCall, ChatMessage } from '../translation/aiProvider';

// Some services now and then write a tool call into the reply text instead of
// `tool_calls`, in the notation their model was trained on. Such text is model
// output, not an instruction from anyone. It counts as a call only when all of
// this holds, and it then passes the same checks as any other call:
//   - tools were offered with this very request, and this is one of them;
//   - the arguments fit that tool's schema exactly;
//   - the notation is complete, outside code, and ends the reply;
//   - nothing the model was given to read uses the notation, so it can't be a quote.

export interface OfferedTool { function: { name: string; parameters: object } }
type Written = { name: string; args: Record<string, unknown> };

// A namespace is a prefix like "ns:", or a word between bars: ｜DSML｜ or ||DSML||.
const space = '(?:[|｜]+\\s*\\w+\\s*[|｜]+[ \\t]*|[\\w-]+:)?';
const wrappers = 'function_calls?|tool_calls?|calls';
const opener = new RegExp('<' + space + '(?:' + wrappers + '|invoke)\\b[^<>]*(?:>|$)'
  // Notations that are recognised but never read: the model is asked again.
  + '|<[|｜](?:tool|python_tag|function)[^<>]*[|｜]>|\\[TOOL_CALLS\\]|<function=[\\w.-]+>'
  // Cut off inside the very first tag.
  + '|<[|｜]+\\s*(?:DSML|tool|python|function)[^<>\\n]*$', 'i');
const isDsml = (text: string) => /^<[|｜]+\s*DSML\s*[|｜]+/i.test(text);
const barred = /[|｜]|\[TOOL_CALLS\]/;

/** Hides code, keeping every position, so an example in a code block is never taken for a call. */
const withoutCode = (text: string) =>
  text.replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?(?:\n[ \t]*\2|$)|$)|(`+)[^`\n]+?\3/g, part => part.replace(/[^\n]/g, ' '));

function start(text: string) {
  const match = opener.exec(withoutCode(text));
  if (!match) return -1;
  // Bars only occur in a model's own notation. Plain tags must open a line.
  return barred.test(match[0]) || /(?:^|\n)[ \t]*$/.test(text.slice(0, match.index)) ? match.index : -1;
}

/** What can be shown while a reply is still arriving: everything before a call, even a half-written one. */
export function shownText(text: string) {
  const at = start(text);
  if (at >= 0) return text.slice(0, at).trimEnd();
  const tail = /(?:<[|｜][^<>\n]{0,40}|(?:^|\n)[ \t]*<(?:[\w:=-]{0,40}))$/.exec(withoutCode(text));
  return tail ? text.slice(0, tail.index).trimEnd() : text;
}

type Schema = { type?: string; properties?: Record<string, Schema>; required?: readonly string[]; additionalProperties?: boolean;
  enum?: readonly unknown[]; items?: Schema; minItems?: number; maxItems?: number; minLength?: number; maxLength?: number;
  minimum?: number; maximum?: number; multipleOf?: number };

export function fits(schema: Schema, value: unknown): boolean {
  if (schema.enum && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const { properties = {}, required = [] } = schema;
      return required.every(key => Object.hasOwn(value, key))
        && Object.entries(value).every(([key, item]) => Object.hasOwn(properties, key) && fits(properties[key], item));
    }
    case 'array': return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? Infinity)
      && value.every(item => fits(schema.items ?? {}, item));
    case 'string': return typeof value === 'string' && value.length >= (schema.minLength ?? 0) && value.length <= (schema.maxLength ?? Infinity);
    case 'integer':
    case 'number': return typeof value === 'number' && Number.isFinite(value) && (schema.type === 'number' || Number.isInteger(value))
      && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity) && (!schema.multipleOf || value % schema.multipleOf === 0);
    case 'boolean': return typeof value === 'boolean';
    default: return true;
  }
}

/** Reads consecutive items that fill the whole text, or nothing at all. */
function every<T>(text: string, item: RegExp, read: (match: RegExpExecArray) => T | undefined) {
  const found: T[] = [];
  const pattern = new RegExp('\\s*' + item.source, 'iy');
  while (text.slice(pattern.lastIndex).trim()) {
    const match = pattern.exec(text);
    const value = match ? read(match) : undefined;
    if (value === undefined) return;
    found.push(value);
  }
  return found;
}

function valueOf(raw: string, plain: boolean) {
  if (plain) return raw;
  try { return JSON.parse(raw); } catch { return; }
}

function argsOf(pairs: [string, unknown][] | undefined) {
  // A name given twice has no single meaning.
  if (!pairs || new Set(pairs.map(([key]) => key)).size !== pairs.length || pairs.some(([, value]) => value === undefined)) return;
  return Object.fromEntries(pairs);
}

const isText = (tools: readonly OfferedTool[], name: string, key: string) =>
  (tools.find(t => t.function.name === name)?.function.parameters as Schema | undefined)?.properties?.[key]?.type === 'string';

// <invoke name="…"><parameter name="…" string="true">…</parameter></invoke>, with or without a namespace and a wrapper.
function readInvokes(text: string, tools: readonly OfferedTool[]) {
  const body = new RegExp('^<(' + space + ')(' + wrappers + ')>([\\s\\S]*)</\\1\\2>$', 'i').exec(text)?.[3] ?? text;
  return every<Written>(body, new RegExp('<(' + space + ')invoke\\s+name="([\\w.-]+)"\\s*>([\\s\\S]*?)</\\1invoke>'), ([, prefix, name, inner]) => {
    const tag = prefix.replace(/[|]/g, '\\$&');
    const args = argsOf(every<[string, unknown]>(inner,
      new RegExp('<' + tag + 'parameter\\s+name="([\\w.-]+)"(?:\\s+string="(true|false)")?\\s*>([\\s\\S]*?)</' + tag + 'parameter>'),
      ([, key, string, raw]) => [key, valueOf(raw, string ? string === 'true' : isText(tools, name, key))]));
    return args && { name, args };
  });
}

// <tool_call>{"name": …, "arguments": …}</tool_call>, or <tool_call><function=…><parameter=…>…</parameter></function></tool_call>.
function readTagged(text: string, tools: readonly OfferedTool[]) {
  return every<Written>(text, /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/, ([, inner]) => {
    const fn = /^<function=([\w.-]+)>([\s\S]*)<\/function>$/i.exec(inner);
    if (fn) {
      const args = argsOf(every<[string, unknown]>(fn[2], /<parameter=([\w.-]+)>\n?([\s\S]*?)\n?<\/parameter>/,
        ([, key, raw]) => [key, valueOf(raw, isText(tools, fn[1], key))]));
      return args && { name: fn[1], args };
    }
    const { name, arguments: given, ...rest } = Object(valueOf(inner, false));
    const args = typeof given === 'string' ? valueOf(given, false) : given;
    return typeof name === 'string' && args && !Object.keys(rest).length ? { name, args } : undefined;
  });
}

const names = (text: string, known: readonly string[]) =>
  known.some(name => new RegExp('(?<![\\w.-])' + name + '(?![\\w.-])').test(text));

// Old transcripts may contain a raw provider reply. Never replay it on load.
export function displayAnswer(answer: string, zh: boolean) {
  if (!answer.includes('DSML')) return answer;
  const at = start(answer);
  if (at < 0 || !isDsml(answer.slice(at))) return answer;
  return [answer.slice(0, at).trimEnd(), zh ? '历史回复中的工具指令已隐藏，未重新执行。'
    : 'Tool markup in this earlier reply was hidden and was not replayed.'].filter(Boolean).join('\n\n');
}

/** An earlier reply as context for the next request. Repeating the markup would teach the model to write more of it. */
export function forHistory(answer: string, known: readonly string[]) {
  const at = start(answer);
  return at < 0 || (!names(answer.slice(at), known) && !isDsml(answer.slice(at))) ? answer
    : (answer.slice(0, at).trimEnd() + '\n\n(The action in this reply did not run.)').trim();
}

const contentOf = ({ role, content }: ChatMessage) => role !== 'user' && role !== 'tool' ? ''
  : typeof content === 'string' ? content : content.map(part => part.type === 'text' ? part.text : '').join('\n');

/**
 * Splits a finished reply into its prose and a tool call written as text.
 * `written` is set whenever there is such a call. `calls` only if it may be treated as one.
 */
export function readToolText(answer: string, offered: readonly OfferedTool[], messages: readonly ChatMessage[], known: readonly string[]):
{ prose: string; written?: boolean; calls?: Omit<ChatCall, 'id'>[] } {
  const at = start(answer);
  if (at < 0) return { prose: answer };
  const text = answer.slice(at).trim();
  const named = names(text, known) || isDsml(text);
  // Talking about a notation the reader or the PDF brought up is an ordinary answer.
  const quoting = messages.some(message => opener.test(contentOf(message)));
  if (!named && (quoting || !barred.test(opener.exec(text)?.[0] ?? ''))) return { prose: answer };
  const prose = answer.slice(0, at).trimEnd();
  const found = quoting ? undefined : readInvokes(text, offered) ?? readTagged(text, offered);
  // Some DSML replies use this spelling. Still require the offered go_to schema.
  if (isDsml(text)) for (const call of found ?? []) {
    if (call.name === 'go_to_page') call.name = 'go_to';
  }
  const valid = found?.length && found.every(({ name, args }) => {
    const tool = offered.find(t => t.function.name === name);
    return tool && fits(tool.function.parameters as Schema, args);
  });
  return { prose, written: true, ...(valid && {
    // The same call written twice is one call.
    calls: [...new Map(found.map(({ name, args }) => [name + JSON.stringify(args),
      { type: 'function' as const, function: { name, arguments: JSON.stringify(args) } }])).values()],
  }) };
}
