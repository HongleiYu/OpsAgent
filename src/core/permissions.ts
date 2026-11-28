import type { ParameterLimit, RoleConfig } from './types';

export type Authorization =
  | { allowed: true }
  | { allowed: false; message: string };

/**
 * Role checks live in the core. The numbers and the tool names come from the
 * business config and the scenario pack.
 */
export function authorize(args: {
  role: RoleConfig;
  toolName: string;
  input: Record<string, unknown>;
  knownTools: string[];
  limits: ParameterLimit[];
}): Authorization {
  if (!args.knownTools.includes(args.toolName)) {
    return {
      allowed: false,
      message: `Tool ${args.toolName} is not part of the active scenario.`,
    };
  }
  if (args.role.tools !== '*' && !args.role.tools.includes(args.toolName)) {
    return {
      allowed: false,
      message: `Role ${args.role.id} is not allowed to call ${args.toolName}.`,
    };
  }
  for (const limit of args.limits) {
    if (limit.tool !== args.toolName) continue;
    const amount = args.input[limit.inputField];
    const cap = args.role.limits[limit.roleLimitField];
    if (typeof amount !== 'number' || typeof cap !== 'number') continue;
    if (amount > cap) {
      return {
        allowed: false,
        message: `${args.toolName} amount ${amount} exceeds the ${args.role.id} limit of ${cap} (${limit.roleLimitField}).`,
      };
    }
  }
  return { allowed: true };
}
