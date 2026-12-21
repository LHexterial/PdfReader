import { CommandError } from '../phase28Contracts';
import type { CommandContext, CommandDescriptor } from '../phase28Contracts';

/** Phase 28 R11 · descriptors by name. The catalogue registers them all; feature code loads only on `run`. */
const commands = new Map<string, CommandDescriptor>();

export function register(descriptor: CommandDescriptor): CommandDescriptor {
  if (commands.has(descriptor.name)) throw new Error(`Command ${descriptor.name} is already registered.`);
  commands.set(descriptor.name, descriptor);
  return descriptor;
}

export function get(name: string): CommandDescriptor | undefined {
  return commands.get(name);
}

export function list(): CommandDescriptor[] {
  return [...commands.values()];
}

/**
 * Loads and runs a command. A `CommandError` (no document, nothing found, not implemented yet, aborted) resolves to
 * undefined, so a key or palette row that can't act does nothing; any other error still surfaces.
 */
export async function runCommand(name: string, args: unknown, ctx: CommandContext): Promise<unknown> {
  const descriptor = commands.get(name);
  if (!descriptor) throw new Error(`Unknown command ${name}.`);
  try {
    const command = await descriptor.load();
    return await command.run(args, ctx);
  } catch (error) {
    if (error instanceof CommandError) return undefined;
    throw error;
  }
}

/** The body of a command whose work order hasn't landed yet. */
export async function notImplemented(): Promise<never> {
  throw new CommandError('invalid', 'not implemented');
}
