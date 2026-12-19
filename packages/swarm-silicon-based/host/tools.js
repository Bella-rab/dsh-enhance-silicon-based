/**
 * Model-facing swarm tools. They are registered once in an AgentToolRegistry
 * and exposed only to the coordinator and the live members of swarms.
 */

export const COORDINATOR_TOOLS = [
  'swarm_spawn', 'swarm_post', 'swarm_read', 'swarm_set_model', 'swarm_retire', 'swarm_finish',
]
export const MEMBER_TOOLS = ['swarm_post', 'swarm_read']

const MODEL_SCHEMA = {
  type: 'object',
  properties: {
    provider: { type: 'string', description: 'Provider id from the DSH model catalog.' },
    model: { type: 'string', description: 'Model id from the DSH model catalog.' },
    reasoning_effort: { type: 'string', description: 'Optional reasoning effort id supported by that model.' },
  },
  required: ['provider', 'model'],
  additionalProperties: false,
}

const OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
}

function tool(options) {
  return { host: 'independent', ...options, output: OUTPUT }
}

function callingAgent(exec, toolName) {
  const agent = exec?.agent
  if (!agent) throw new Error(`${toolName} requires a calling agent`)
  return agent
}

export function createSwarmTools(api) {
  return [
    tool({
      name: 'swarm_spawn',
      description: 'Coordinator only. Create one named member of the current swarm with a public brief, optionally in its own isolated Git worktree, and wake it to start working. The brief is posted to the shared message board.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Unique member name: 1-24 lowercase letters, digits or hyphens starting with a letter, e.g. parser, api-tests, fix-1.' },
          role: { type: 'string', enum: ['worker', 'verifier', 'researcher'], description: 'worker (default) implements and commits; verifier reviews diffs and runs tests without editing code; researcher only investigates and reports evidence.' },
          brief: { type: 'string', description: 'Public brief posted to the board: what the member owns, what it must not touch, and the definition of done.' },
          group: { type: 'string', description: 'Optional pool name so @group mentions reach pooled members, e.g. fix for fix-1 and fix-2.' },
          model: MODEL_SCHEMA,
          isolate: { type: 'boolean', description: 'Override the swarm default for an isolated Git worktree. Defaults to the swarm setting when omitted.' },
        },
        required: ['name', 'brief'],
        additionalProperties: false,
      },
      execute: async (args, exec) => JSON.stringify(await api.spawn(callingAgent(exec, 'swarm_spawn'), args)),
    }),
    tool({
      name: 'swarm_post',
      description: 'Append one post to the shared swarm message board. Mention other members with @name, @group or @all; mentioned waiting members and the coordinator wake automatically. This is the only coordination channel between members.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Post body. @mentions inside the text are routed as recipients.' },
          to: { type: 'array', items: { type: 'string' }, description: 'Explicit recipients: member names, group names, coordinator, or all.' },
          kind: { type: 'string', enum: ['brief', 'message', 'report', 'verdict', 'question'], description: 'Optional post kind; defaults to message.' },
        },
        required: ['text'],
        additionalProperties: false,
      },
      execute: async (args, exec) => JSON.stringify(await api.post(callingAgent(exec, 'swarm_post'), args)),
    }),
    tool({
      name: 'swarm_read',
      description: 'Read recent posts from the shared swarm message board, optionally after a sequence number or filtered to one member. Read-only; does not wake anyone.',
      parameters: {
        type: 'object',
        properties: {
          since: { type: 'integer', description: 'Return posts with seq greater than this value. Defaults to 0.' },
          limit: { type: 'integer', description: 'Maximum number of posts to return, 1-100. Defaults to 30.' },
          member: { type: 'string', description: 'Optional member name or coordinator: keep posts sent by or mentioning that member.' },
        },
        additionalProperties: false,
      },
      isConcurrencySafe: () => true,
      execute: async (args, exec) => JSON.stringify(api.read(callingAgent(exec, 'swarm_read'), args)),
    }),
    tool({
      name: 'swarm_set_model',
      description: 'Coordinator only. Switch the model of one non-retired member. A waiting member keeps its conversation and uses the new model on its next step; a paused member is woken to continue.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Member name to update.' },
          model: MODEL_SCHEMA,
        },
        required: ['name', 'model'],
        additionalProperties: false,
      },
      execute: async (args, exec) => JSON.stringify(await api.setModel(callingAgent(exec, 'swarm_set_model'), args)),
    }),
    tool({
      name: 'swarm_retire',
      description: 'Coordinator only. Remove a member from the swarm. Its isolated worktree is deleted; dirty changes refuse unless force=true. Committed branch commits are kept for review and never merged or pushed automatically.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Member name to remove.' },
          force: { type: 'boolean', description: 'Discard uncommitted worktree changes when removing. Defaults to false.' },
        },
        required: ['name'],
        additionalProperties: false,
      },
      execute: async (args, exec) => JSON.stringify(await api.retire(callingAgent(exec, 'swarm_retire'), args)),
    }),
    tool({
      name: 'swarm_finish',
      description: 'Coordinator only. Mark the current swarm finished, stop monitor alerts, and record the final summary on the board. Report branches and remaining integration steps in the summary.',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Final summary: results, branches, verification outcome, and anything left for the user.' },
        },
        required: ['summary'],
        additionalProperties: false,
      },
      execute: async (args, exec) => JSON.stringify(await api.finish(callingAgent(exec, 'swarm_finish'), args)),
    }),
  ]
}
