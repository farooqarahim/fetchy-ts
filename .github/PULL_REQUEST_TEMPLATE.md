## Summary

<!-- One paragraph -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Docs only
- [ ] Internal / chore

## Checklist

- [ ] Tests added or updated
- [ ] `npm run ci` passes
- [ ] Changeset added (`npx changeset`) for any user-visible change
- [ ] No runtime dependencies added
- [ ] No Node-only HTTP APIs added
- [ ] No non-goal feature added
- [ ] If this touches error messages, `test/redaction.test.ts` was updated
- [ ] If this adds a new edge case, it has an `edge case #N` marker in a test

## Non-goals Reminder

- No XHR backend.
- No global defaults.
- No automatic schema validation.
- No cookie jar or proxy configuration.
- No retry behavior in the core entry point.
- No SSE auto-reconnect in v1.
- No request/response transformation pipeline beyond hooks.
