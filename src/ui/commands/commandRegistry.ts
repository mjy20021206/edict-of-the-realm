export type CommandAvailability = true | string;

export type CommandDefinition<Context, Result = void> = {
  id: string;
  label: string;
  available?: (context: Context) => CommandAvailability | Promise<CommandAvailability>;
  handler: (context: Context) => Result | Promise<Result>;
};

export class CommandRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandRegistryError';
  }
}

/**
 * A launcher-only command registry. It deliberately owns routing, not game
 * state: page buttons, shortcuts and the future floating orb share this API.
 */
export class CommandRegistry<Context> {
  private readonly commands = new Map<string, CommandDefinition<Context>>();

  register<Result = void>(definition: CommandDefinition<Context, Result>): () => void {
    if (!definition.id.trim() || !definition.label.trim() || typeof definition.handler !== 'function') {
      throw new CommandRegistryError('命令必须包含稳定 ID、名称和处理器。');
    }
    if (this.commands.has(definition.id)) throw new CommandRegistryError(`重复注册命令：${definition.id}`);
    this.commands.set(definition.id, definition as CommandDefinition<Context>);
    return () => { this.commands.delete(definition.id); };
  }

  async availability(id: string, context: Context): Promise<CommandAvailability> {
    const command = this.commands.get(id);
    if (!command) throw new CommandRegistryError(`未知命令：${id}`);
    return command.available ? command.available(context) : true;
  }

  async dispatch<Result = void>(id: string, context: Context): Promise<Result> {
    const command = this.commands.get(id);
    if (!command) throw new CommandRegistryError(`未知命令：${id}`);
    const available = await this.availability(id, context);
    if (available !== true) throw new CommandRegistryError(available || '当前功能不可用。');
    return command.handler(context) as Result | Promise<Result>;
  }

  has(id: string): boolean {
    return this.commands.has(id);
  }
}

