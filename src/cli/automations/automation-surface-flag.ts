import type { AutomationCreateInput } from '../../shared/automations/automation-definition'
import { AGENT_LAUNCH_SURFACES } from '../../shared/agent-launch/contracts/agent-launch-surface'
import { hasExtraAgentArgs } from '../../shared/agent-launch/startup/automation-extra-agent-args'
import { getRequiredStringFlag } from '../arguments/flags'
import { RuntimeClientError } from '../runtime/connection/types'
import { getExtraAgentArgsFlag } from './automation-extra-agent-args-flag'

export function getAutomationLaunchFields(
  flags: Map<string, string | boolean>
): Pick<AutomationCreateInput, 'extraAgentArgs' | 'launchSetupPatch'> {
  const extraAgentArgs = getExtraAgentArgsFlag(flags)
  if (!flags.has('surface')) {
    return { extraAgentArgs }
  }
  const raw = getRequiredStringFlag(flags, 'surface')
  const surface = AGENT_LAUNCH_SURFACES.find((candidate) => candidate === raw)
  if (!surface) {
    throw new RuntimeClientError('invalid_argument', '--surface must be one of: chat, terminal')
  }
  if (surface === 'chat' && hasExtraAgentArgs(extraAgentArgs)) {
    throw new RuntimeClientError(
      'invalid_argument',
      '--extra-agent-args applies to terminal runs; omit it for --surface chat.'
    )
  }
  return {
    launchSetupPatch: {
      surface,
      ...(extraAgentArgs !== undefined
        ? { arguments: { kind: 'legacy-extras', value: extraAgentArgs } }
        : {})
    }
  }
}
