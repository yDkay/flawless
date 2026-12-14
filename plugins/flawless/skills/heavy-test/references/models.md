<!-- Generated from shared/references/models.md by tools/sync.mjs. Edit the source, not this copy. -->
# Models and retries

Read by the orchestrator at step 0 and by every lead.

## One model: the session's

Every subagent of a run runs on the session's model. No dispatch sets
the Agent tool's `model` or names an agent type that sets its own: the
step leads go out as `flawless:lead`, an agent file with no model
(`references/lead-dispatch.md`, The lead type), and the browser
subagents and every subagent kind of the step files as general-purpose,
all with no `model`, so each runs on the model of the session or lead
that sent it, which is the session's.
When the user set a default subagent model in Claude Code, the Agent
tool uses that instead; that is the user's setting, and the skill never
changes it.

Each judgment of cause or attribution is its own small dispatch (the
attribution, the reviewer), so one failed dispatch costs one small piece
of work, never a step.

## Retries

A dispatch whose return misses a named field, or is empty, with no
complete return block on disk (`SKILL.md`, Subagent returns), is sent
once more to a fresh subagent with the same prompt, on the same model.
A reply that is only a refusal notice, with no complete block on disk,
is never sent again, in the same words or in others: the model declined
that work. A lead is the exception (`SKILL.md`, Leads, On return).

When that try fails too, or the reply was a refusal, the kind's own
line in its reference file says what that counts as, or it is named
under Blocked (`refused by the model` for a refusal) and its step goes
on without it.
