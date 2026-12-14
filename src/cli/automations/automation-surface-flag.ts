import type {
  Automation,
  AutomationCreateInput
} from '../../shared/automations/automation-definition'
import { AGENT_LAUNCH_SURFACES } from '../../shared/agent-launch/contracts/agent-launch-surface'
import { hasExtraAgentArgs } from '../../shared/agent-launch/startup/automation-extra-agent-args'
import { getRequiredStringFlag } from '../arguments/flags'
import { RuntimeClientError } from '../runtime/connection/types'
import { getExtraAgentArgsFlag } from './automation-extra-agent-args-flag'
import { getAutomationSetupFlag } from './automation-setup-flag'

export function getAutomationLaunchFields(flags: Map<string, string | boolean>): Pick<
  AutomationCreateInput,
  'extraAgentArgs' | 'launchSetupPatch'
> & {
  setupDecision: ReturnType<typeof getAutomationSetupFlag>
} {
  const setupDecision = getAutomationSetupFlag(flags)
  const extraAgentArgs = getExtraAgentArgsFlag(flags)
  if (!flags.has('surface')) {
    return { extraAgentArgs, setupDecision }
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
    setupDecision,
    launchSetupPatch: {
      surface,
      ...(extraAgentArgs !== undefined
        ? { arguments: { kind: 'legacy-extras', value: extraAgentArgs } }
        : {})
    }
  }
}

export function assertAutomationSurface(
  automation: Pick<Automation, 'bot'>,
  fields: Pick<AutomationCreateInput, 'launchSetupPatch'>
): void {
  if (automation.bot && fields.launchSetupPatch) {
    throw new RuntimeClientError(
      'invalid_argument',
      '--surface applies only to provider automations; a bot always runs in Chat.'
    )
  }
}
